import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { In, type Repository } from 'typeorm';
import { AssetEntity } from '../assets/entities/asset.entity';
import { FfmpegService } from '../ffmpeg/ffmpeg.service';
import { ProjectsService } from '../projects/projects.service';
import { StorageService } from '../storage/storage.service';
import { toCapcutTimeline } from './capcut-timeline';
import {
  CapcutExportError,
  exportCapcutZip,
  validateTimeline,
  type MediaSource,
  type Timeline,
} from './core';

export interface CapcutExportFile {
  fileName: string;
  stream: Readable;
}

interface PreparedExport {
  timeline: Timeline;
  assets: Map<string, AssetEntity>;
}

const blankCoverLongSide = 640;

function toEvenSize(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}

@Injectable()
export class CapcutExportService {
  private readonly logger = new Logger(CapcutExportService.name);

  constructor(
    private readonly projectsService: ProjectsService,
    @InjectRepository(AssetEntity) private readonly assets: Repository<AssetEntity>,
    private readonly storageService: StorageService,
    private readonly ffmpegService: FfmpegService,
  ) {}

  // Web gọi trước khi tải để báo lỗi ngay trên trang thay vì tải về một tệp lỗi.
  async checkExport(projectId: string): Promise<void> {
    await this.prepareExport(projectId);
  }

  // signal báo người tải đã ngắt: hủy ngay gói ZIP và các kết nối R2 thay vì để treo tới khi R2 tự cắt.
  async createExport(projectId: string, signal?: AbortSignal): Promise<CapcutExportFile> {
    const { timeline, assets } = await this.prepareExport(projectId);
    const cover = await this.createCover(timeline, assets);
    const sources: Readable[] = [];
    const stream = await exportCapcutZip(timeline, {
      cover,
      mediaSource: this.createMediaSource(timeline, assets, sources),
    });
    // Nest chỉ nghe lỗi đầu tiên của stream trả về; lỗi lặp lại (vd. R2 ngắt giữa chừng) không được làm sập tiến trình.
    stream.on('error', () => this.logger.warn(`Dự án ${projectId}: gói CapCut dừng giữa chừng`));
    const abort = () => {
      sources.forEach((source) => source.destroy());
      stream.destroy();
    };

    if (signal?.aborted) {
      abort();
    } else {
      signal?.addEventListener('abort', abort, { once: true });
    }

    return { fileName: `${timeline.name}.zip`, stream };
  }

  private async prepareExport(projectId: string): Promise<PreparedExport> {
    const project = await this.projectsService.getProject(projectId);
    const assetIds = [
      ...new Set(
        project.timeline.tracks.flatMap((track) =>
          track.clips.flatMap((clip) => (clip.assetId ? [clip.assetId] : [])),
        ),
      ),
    ];
    const assets =
      assetIds.length > 0 ? await this.assets.findBy({ id: In(assetIds), status: 'ready' }) : [];
    const assetsById = new Map(assets.map((asset) => [asset.id, asset]));

    try {
      const timeline = toCapcutTimeline(project, assetsById);
      validateTimeline(timeline);
      return { timeline, assets: assetsById };
    } catch (error) {
      if (error instanceof CapcutExportError) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }
  }

  private createMediaSource(
    timeline: Timeline,
    assets: Map<string, AssetEntity>,
    openedSources: Readable[],
  ): MediaSource {
    const assetsByFile = new Map(
      timeline.assets.flatMap((item) => {
        const asset = assets.get(item.id);
        return asset ? [[item.file, asset] as const] : [];
      }),
    );
    const findAsset = (file: string): AssetEntity => {
      const asset = assetsByFile.get(file);

      if (!asset) {
        throw new CapcutExportError(`Không tìm thấy tệp media ${file}.`);
      }

      return asset;
    };

    return {
      size: async (file) => Number(findAsset(file).sizeBytes),
      open: (file) => {
        const source = this.storageService.openObjectStream(findAsset(file).storageKey);
        openedSources.push(source);
        return source;
      },
    };
  }

  // Ảnh bìa lấy thumbnail của video đầu tiên; dự án chỉ có ảnh/chữ hoặc thiếu thumbnail dùng nền đen.
  private async createCover(timeline: Timeline, assets: Map<string, AssetEntity>): Promise<Buffer> {
    const thumbnailKey = timeline.assets
      .map((item) => assets.get(item.id)?.thumbnailKey)
      .find((key) => key);

    if (thumbnailKey) {
      try {
        return Buffer.from(await this.storageService.readObject(thumbnailKey));
      } catch {
        this.logger.warn('Không đọc được thumbnail làm ảnh bìa CapCut, dùng nền đen');
      }
    }

    return this.createBlankCover(timeline.canvas);
  }

  private async createBlankCover(canvas: Timeline['canvas']): Promise<Buffer> {
    const ratio = blankCoverLongSide / Math.max(canvas.width, canvas.height);
    const temporaryDirectory = await mkdtemp(join(tmpdir(), 'ag-go-video-capcut-cover-'));

    try {
      const outputPath = join(temporaryDirectory, 'cover.jpg');
      await this.ffmpegService.createBlankImage({
        outputPath,
        width: toEvenSize(canvas.width * ratio),
        height: toEvenSize(canvas.height * ratio),
      });
      return await readFile(outputPath);
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  }
}
