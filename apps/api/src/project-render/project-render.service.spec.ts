import 'reflect-metadata';
import type { ProjectResponse, ProjectTimeline } from '@ag-go-video-editor/shared';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Repository } from 'typeorm';
import { afterEach, describe, expect, it } from 'vitest';
import type { AssetEntity } from '../assets/entities/asset.entity';
import type { FfmpegService, RenderVideoOptions } from '../ffmpeg/ffmpeg.service';
import { ProjectExportSourcesService } from '../project-export/project-export-sources.service';
import type { ProjectsService } from '../projects/projects.service';
import type { StorageService } from '../storage/storage.service';
import {
  abandonedRenderAfterMs,
  keepFinishedRenderMs,
  ProjectRenderService,
} from './project-render.service';

const projectId = '5cbf2d54-14d9-43a0-9a7c-4739c0570243';
const videoAsset = {
  id: '8a199cbc-55ae-4d41-8d14-84c67c0c7fc6',
  kind: 'video',
  filename: 'clip.mp4',
  sizeBytes: '1000',
  storageKey: 'assets/video/original.mp4',
  status: 'ready',
} as AssetEntity;

const timeline: ProjectTimeline = {
  tracks: [
    {
      id: 'main',
      muted: false,
      clips: [
        { id: 'a', kind: 'video', assetId: videoAsset.id, start: 0, trimStart: 1, trimEnd: 5 },
      ],
    },
  ],
};

interface PendingRender {
  arguments_: string[];
  options: RenderVideoOptions;
  finish: () => Promise<void>;
  fail: () => void;
}

function deferredRender() {
  const renders: PendingRender[] = [];
  const renderVideo = (arguments_: string[], options: RenderVideoOptions) =>
    new Promise<void>((resolve, reject) => {
      if (options.signal.aborted) {
        reject(new Error('killed'));
        return;
      }

      options.signal.addEventListener('abort', () => reject(new Error('killed')));
      renders.push({
        arguments_,
        options,
        finish: async () => {
          await writeFile(join(options.cwd, 'output.mp4'), Buffer.alloc(4321));
          resolve();
        },
        fail: () => reject(new Error('ffmpeg lỗi')),
      });
    });

  return { renders, renderVideo };
}

const services: ProjectRenderService[] = [];

function setup(
  options: { timeline?: ProjectTimeline; download?: (path: string) => Promise<void> } = {},
) {
  const { renders, renderVideo } = deferredRender();
  const projectsService = {
    getProject: async (id: string) =>
      ({ id, name: 'Phim thử', timeline: options.timeline ?? timeline }) as ProjectResponse,
  };
  const assetRepository = { findBy: async () => [videoAsset] };
  const storageService = {
    downloadObjectToFile: async (_key: string, path: string) =>
      options.download ? options.download(path) : writeFile(path, 'VIDEO'),
  };
  const exportSources = new ProjectExportSourcesService(
    projectsService as unknown as ProjectsService,
    assetRepository as unknown as Repository<AssetEntity>,
    storageService as unknown as StorageService,
  );
  const service = new ProjectRenderService(
    exportSources,
    storageService as unknown as StorageService,
    {
      probeAudio: async () => ({ channels: 2, sampleRate: 48000 }),
      renderVideo,
    } as unknown as FfmpegService,
  );
  services.push(service);

  return { service, renders };
}

async function until(check: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200 && !check(); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }

  expect(check()).toBe(true);
}

afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.onModuleDestroy()));
});

describe('ProjectRenderService', () => {
  it('tải tệp gốc, dựng trong thư mục tạm rồi giữ MP4 để tải về', async () => {
    const { service, renders } = setup();

    const started = await service.startRender(projectId);
    expect(started).toMatchObject({
      status: 'preparing',
      progress: 0,
      width: 1920,
      height: 1080,
      fps: 30,
      durationSeconds: 4,
      fileName: 'Phim_thu-5cbf2d54.mp4',
      sizeBytes: null,
    });

    await until(() => renders.length === 1);
    const render = renders[0]!;
    const workDirectory = render.options.cwd;
    expect(existsSync(join(workDirectory, 'media/clip-8a199cbc.mp4'))).toBe(true);
    expect(render.arguments_.join(' ')).toContain('-ss 1 -t 4 -i media/clip-8a199cbc.mp4');
    expect(render.arguments_.join(' ')).toContain('[0:a]aformat');
    expect(service.getRender(started.id)).toMatchObject({ status: 'rendering', progress: 0.2 });

    render.options.onProgress(2);
    expect(service.getRender(started.id).progress).toBe(0.6);

    await render.finish();
    await until(() => service.getRender(started.id).status === 'completed');
    expect(service.getRender(started.id)).toMatchObject({ progress: 1, sizeBytes: 4321 });
    expect(service.getRenderFile(started.id)).toEqual({
      path: join(workDirectory, 'output.mp4'),
      sizeBytes: 4321,
      fileName: 'Phim_thu-5cbf2d54.mp4',
    });

    await service.discardRender(started.id);
    expect(existsSync(workDirectory)).toBe(false);
    expect(() => service.getRender(started.id)).toThrow(NotFoundException);
  });

  it('chỉ một lượt dựng mỗi lúc và chưa xong thì chưa cho tải', async () => {
    const { service, renders } = setup();

    const first = await service.startRender(projectId);
    await expect(service.startRender(projectId)).rejects.toThrow(ConflictException);
    expect(() => service.getRenderFile(first.id)).toThrow(ConflictException);

    await until(() => renders.length === 1);
    await renders[0]!.finish();
    await until(() => service.getRender(first.id).status === 'completed');
    await expect(service.startRender(projectId)).resolves.toMatchObject({ status: 'preparing' });
  });

  it('hủy giữa chừng dừng ffmpeg và xóa thư mục tạm', async () => {
    const { service, renders } = setup();

    const started = await service.startRender(projectId);
    await until(() => renders.length === 1);
    const { signal, cwd } = renders[0]!.options;

    await service.discardRender(started.id);
    expect(signal.aborted).toBe(true);
    expect(existsSync(cwd)).toBe(false);
  });

  it('trang không hỏi tiến độ quá lâu thì tự dừng; lượt đã xong quá hạn thì xóa', async () => {
    const { service, renders } = setup();

    const abandoned = await service.startRender(projectId);
    await until(() => renders.length === 1);
    await service.sweep(Date.now() + abandonedRenderAfterMs + 1);
    await until(() => service.getRender(abandoned.id).status === 'cancelled');
    await until(() => !existsSync(renders[0]!.options.cwd));

    const finished = await service.startRender(projectId);
    await until(() => renders.length === 2);
    await renders[1]!.finish();
    await until(() => service.getRender(finished.id).status === 'completed');
    const workDirectory = renders[1]!.options.cwd;

    await service.sweep(Date.now() + keepFinishedRenderMs + 1);
    expect(() => service.getRender(finished.id)).toThrow(NotFoundException);
    expect(existsSync(workDirectory)).toBe(false);
  });

  it('lỗi tải tệp gốc hoặc lỗi ffmpeg báo tiếng Việt và dọn thư mục tạm', async () => {
    const failedDownload = setup({
      download: async () => {
        throw new Error('R2 ngắt kết nối');
      },
    });
    const first = await failedDownload.service.startRender(projectId);
    await until(() => failedDownload.service.getRender(first.id).status === 'failed');
    expect(failedDownload.service.getRender(first.id).error).toBe(
      'Không tải được tệp gốc từ kho lưu trữ. Thử xuất lại.',
    );

    const failedRender = setup();
    const second = await failedRender.service.startRender(projectId);
    await until(() => failedRender.renders.length === 1);
    failedRender.renders[0]!.fail();
    await until(() => failedRender.service.getRender(second.id).status === 'failed');
    expect(failedRender.service.getRender(second.id).error).toBe(
      'Không dựng được video. Thử xuất lại.',
    );
    expect(existsSync(failedRender.renders[0]!.options.cwd)).toBe(false);
  });

  it('dự án trống báo lỗi 400 ngay, không tạo lượt xuất', async () => {
    const { service } = setup({ timeline: { tracks: [] } });

    await expect(service.startRender(projectId)).rejects.toThrow(BadRequestException);
    await expect(service.startRender(projectId)).rejects.toThrow(/chưa có clip/);
  });
});
