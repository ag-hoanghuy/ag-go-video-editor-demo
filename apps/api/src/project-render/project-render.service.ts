import type { ProjectRenderResponse, ProjectRenderStatus } from '@ag-go-video-editor/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AssetEntity } from '../assets/entities/asset.entity';
import { FfmpegService } from '../ffmpeg/ffmpeg.service';
import { toExportMediaFile, toExportProjectName } from '../project-export/export-names';
import { ProjectExportSourcesService } from '../project-export/project-export-sources.service';
import { StorageService } from '../storage/storage.service';
import { buildRenderArguments } from './render-ffmpeg';
import {
  RenderPlanError,
  toRenderPlan,
  type RenderPlan,
  type RenderTextLayer,
} from './render-plan';
import { buildTrackSubtitles } from './render-subtitles';

export interface ProjectRenderFile {
  path: string;
  sizeBytes: number;
  fileName: string;
}

interface RenderJob {
  id: string;
  projectId: string;
  status: ProjectRenderStatus;
  progress: number;
  plan: RenderPlan;
  fileName: string;
  workDirectory: string | null;
  outputPath: string | null;
  sizeBytes: number | null;
  error: string | null;
  abort: AbortController;
  lastPolledAt: number;
  finishedAt: number | null;
  // Xong khi lượt dựng đã dừng hẳn và dọn thư mục nếu thất bại/bị hủy.
  settled: Promise<void>;
}

// Lỗi đã có thông báo tiếng Việt an toàn để hiện cho người dùng.
class RenderStepError extends Error {}

export const renderWorkDirectoryPrefix = 'ag-go-project-render-';
// Web hỏi tiến độ mỗi giây; quá lâu không hỏi coi như trang đã đóng, dừng để khỏi tốn CPU.
export const abandonedRenderAfterMs = 60_000;
// Giữ tệp đã xuất để tải lại nếu lần tải trước hỏng.
export const keepFinishedRenderMs = 30 * 60_000;
const sweepIntervalMs = 15_000;
// Phần tiến độ dành cho bước tải tệp gốc từ R2; phần còn lại là ffmpeg dựng video.
const downloadProgressShare = 0.2;

const isRunning = (job: RenderJob): boolean =>
  job.status === 'preparing' || job.status === 'rendering';

@Injectable()
export class ProjectRenderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ProjectRenderService.name);
  private readonly jobs = new Map<string, RenderJob>();
  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly exportSources: ProjectExportSourcesService,
    private readonly storageService: StorageService,
    private readonly ffmpegService: FfmpegService,
  ) {}

  // API tắt ngang giữa lượt xuất thì thư mục tạm còn sót lại; dọn khi khởi động.
  async onModuleInit(): Promise<void> {
    const root = tmpdir();
    const entries = await readdir(root).catch(() => []);

    await Promise.all(
      entries
        .filter((entry) => entry.startsWith(renderWorkDirectoryPrefix))
        .map((entry) => this.removeDirectory(join(root, entry))),
    );
    this.sweepTimer = setInterval(() => void this.sweep(), sweepIntervalMs);
    this.sweepTimer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
    }

    await Promise.all([...this.jobs.keys()].map((id) => this.discardRender(id)));
  }

  async startRender(projectId: string): Promise<ProjectRenderResponse> {
    this.assertIdle();
    const { project, assets } = await this.exportSources.loadProject(projectId);
    let plan: RenderPlan;

    try {
      plan = toRenderPlan(project.timeline, assets);
    } catch (error) {
      if (error instanceof RenderPlanError) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }

    // Kiểm lại sau khi đọc DB: hai yêu cầu gửi cùng lúc không được chạy song song.
    this.assertIdle();
    const job: RenderJob = {
      id: randomUUID(),
      projectId,
      status: 'preparing',
      progress: 0,
      plan,
      fileName: `${toExportProjectName(project.name, project.id)}.mp4`,
      workDirectory: null,
      outputPath: null,
      sizeBytes: null,
      error: null,
      abort: new AbortController(),
      lastPolledAt: Date.now(),
      finishedAt: null,
      settled: Promise.resolve(),
    };

    this.jobs.set(job.id, job);
    job.settled = this.run(job, assets);
    return this.toResponse(job);
  }

  getRender(id: string): ProjectRenderResponse {
    const job = this.requireJob(id);
    job.lastPolledAt = Date.now();
    return this.toResponse(job);
  }

  getRenderFile(id: string): ProjectRenderFile {
    const job = this.requireJob(id);

    if (job.status !== 'completed' || !job.outputPath || job.sizeBytes === null) {
      throw new ConflictException('Video chưa xuất xong.');
    }

    return { path: job.outputPath, sizeBytes: job.sizeBytes, fileName: job.fileName };
  }

  // Người dùng đóng hộp thoại hoặc API tắt: dừng nếu đang chạy, đợi dừng hẳn rồi xóa tệp tạm.
  async discardRender(id: string): Promise<void> {
    const job = this.jobs.get(id);

    if (!job) {
      return;
    }

    this.jobs.delete(id);
    job.abort.abort();
    await job.settled;
    await this.removeWorkDirectory(job);
  }

  async sweep(now = Date.now()): Promise<void> {
    for (const job of [...this.jobs.values()]) {
      if (isRunning(job) && now - job.lastPolledAt > abandonedRenderAfterMs) {
        this.logger.warn(`Lượt xuất ${job.id}: trang không còn hỏi tiến độ, dừng dựng`);
        job.abort.abort();
      } else if (job.finishedAt !== null && now - job.finishedAt > keepFinishedRenderMs) {
        await this.discardRender(job.id);
      }
    }
  }

  private assertIdle(): void {
    if ([...this.jobs.values()].some(isRunning)) {
      throw new ConflictException('Máy chủ đang xuất một video khác. Thử lại sau ít phút.');
    }
  }

  private requireJob(id: string): RenderJob {
    const job = this.jobs.get(id);

    if (!job) {
      throw new NotFoundException('Lượt xuất không còn trên máy chủ (đã hết hạn). Hãy xuất lại.');
    }

    return job;
  }

  private async run(job: RenderJob, assets: Map<string, AssetEntity>): Promise<void> {
    const { signal } = job.abort;

    try {
      job.workDirectory = await mkdtemp(join(tmpdir(), renderWorkDirectoryPrefix));
      const mediaFiles = await this.downloadMedia(job, assets);
      const audioAssetIds = await this.findAudioAssets(job, assets, mediaFiles);
      const subtitleFiles = await this.writeSubtitles(job);

      job.status = 'rendering';
      job.progress = downloadProgressShare;
      job.outputPath = join(job.workDirectory, 'output.mp4');

      try {
        await this.ffmpegService.renderVideo(
          buildRenderArguments(job.plan, {
            mediaFiles,
            audioAssetIds,
            subtitleFiles,
            outputFile: 'output.mp4',
          }),
          {
            cwd: job.workDirectory,
            signal,
            onProgress: (seconds) => {
              const rendered = Math.min(1, seconds / job.plan.durationSeconds);
              job.progress = downloadProgressShare + (1 - downloadProgressShare) * rendered;
            },
          },
        );
      } catch (error) {
        if (signal.aborted) {
          throw error;
        }

        this.logFailure(job, error);
        throw new RenderStepError('Không dựng được video. Thử xuất lại.');
      }

      job.sizeBytes = (await stat(job.outputPath)).size;
      job.status = 'completed';
      job.progress = 1;
      this.logger.log(`Lượt xuất ${job.id}: xong ${job.sizeBytes} byte`);
    } catch (error) {
      if (signal.aborted) {
        job.status = 'cancelled';
      } else {
        job.status = 'failed';
        job.error =
          error instanceof RenderStepError ? error.message : 'Xuất video thất bại. Thử xuất lại.';

        if (!(error instanceof RenderStepError)) {
          this.logFailure(job, error);
        }
      }

      job.outputPath = null;
      await this.removeWorkDirectory(job);
    } finally {
      job.finishedAt = Date.now();
    }
  }

  // Tải tuần tự: ổn định hơn khi mạng tới R2 chập chờn, và tiến độ tăng theo dung lượng đã tải.
  private async downloadMedia(
    job: RenderJob,
    assets: Map<string, AssetEntity>,
  ): Promise<Map<string, string>> {
    const used = job.plan.assetIds.flatMap((id) => {
      const asset = assets.get(id);
      return asset ? [asset] : [];
    });
    const totalBytes = used.reduce((sum, asset) => sum + Number(asset.sizeBytes), 0) || 1;
    const files = new Map<string, string>();
    let downloadedBytes = 0;

    await mkdir(join(this.requireWorkDirectory(job), 'media'));

    for (const asset of used) {
      const file = `media/${toExportMediaFile(asset)}`;

      try {
        await this.storageService.downloadObjectToFile(
          asset.storageKey,
          join(this.requireWorkDirectory(job), file),
          {
            signal: job.abort.signal,
            onBytes: (byteLength) => {
              downloadedBytes += byteLength;
              job.progress =
                (downloadProgressShare * Math.min(downloadedBytes, totalBytes)) / totalBytes;
            },
          },
        );
      } catch (error) {
        if (job.abort.signal.aborted) {
          throw error;
        }

        this.logFailure(job, error);
        throw new RenderStepError('Không tải được tệp gốc từ kho lưu trữ. Thử xuất lại.');
      }

      files.set(asset.id, file);
    }

    return files;
  }

  // Đọc lỗi thì coi như video không có tiếng: vẫn xuất được hình.
  private async findAudioAssets(
    job: RenderJob,
    assets: Map<string, AssetEntity>,
    mediaFiles: Map<string, string>,
  ): Promise<Set<string>> {
    const withAudio = new Set<string>();

    for (const [assetId, file] of mediaFiles) {
      if (assets.get(assetId)?.kind !== 'video') {
        continue;
      }

      try {
        if (await this.ffmpegService.probeAudio(join(this.requireWorkDirectory(job), file))) {
          withAudio.add(assetId);
        }
      } catch {
        this.logger.warn(`Lượt xuất ${job.id}: không đọc được tiếng của asset ${assetId}`);
      }
    }

    return withAudio;
  }

  private async writeSubtitles(job: RenderJob): Promise<Map<number, string>> {
    const files = new Map<number, string>();

    for (const [trackIndex, track] of job.plan.tracks.entries()) {
      const textLayers = track.layers.filter(
        (layer): layer is RenderTextLayer => layer.type === 'text',
      );

      if (textLayers.length > 0) {
        const file = `text-${trackIndex}.ass`;
        await writeFile(
          join(this.requireWorkDirectory(job), file),
          buildTrackSubtitles(textLayers, job.plan.canvas),
          'utf8',
        );
        files.set(trackIndex, file);
      }
    }

    return files;
  }

  private requireWorkDirectory(job: RenderJob): string {
    if (!job.workDirectory) {
      throw new Error('Thiếu thư mục làm việc của lượt xuất.');
    }

    return job.workDirectory;
  }

  private async removeWorkDirectory(job: RenderJob): Promise<void> {
    if (job.workDirectory) {
      await this.removeDirectory(job.workDirectory);
      job.workDirectory = null;
    }
  }

  private async removeDirectory(directory: string): Promise<void> {
    try {
      await rm(directory, { recursive: true, force: true, maxRetries: 3 });
    } catch (error) {
      this.logger.error(
        `Không xóa được thư mục xuất tạm ${directory}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private logFailure(job: RenderJob, error: unknown): void {
    this.logger.error(
      `Lượt xuất ${job.id} (dự án ${job.projectId}) thất bại`,
      error instanceof Error ? error.stack : String(error),
    );
  }

  private toResponse(job: RenderJob): ProjectRenderResponse {
    return {
      id: job.id,
      status: job.status,
      progress: Number(job.progress.toFixed(4)),
      width: job.plan.canvas.width,
      height: job.plan.canvas.height,
      fps: job.plan.fps,
      durationSeconds: job.plan.durationSeconds,
      fileName: job.fileName,
      sizeBytes: job.sizeBytes,
      error: job.error,
    };
  }
}
