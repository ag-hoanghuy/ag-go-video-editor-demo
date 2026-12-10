import type { ProjectResponse } from '@ag-go-video-editor/shared';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { ServerResponse } from 'node:http';
import type { Readable } from 'node:stream';
import { In, type Repository } from 'typeorm';
import { AssetEntity } from '../assets/entities/asset.entity';
import { ProjectsService } from '../projects/projects.service';
import { StorageService } from '../storage/storage.service';

export interface ExportProject {
  project: ProjectResponse;
  // Chỉ gồm tệp sẵn sàng; clip trỏ tới tệp đã xóa/lỗi sẽ bị bên dựng gói báo lỗi.
  assets: Map<string, AssetEntity>;
}

// 'close' cũng đến khi tải xong; chỉ báo hủy khi kết nối đóng lúc chưa gửi hết.
export function abortWhenResponseClosesEarly(response: ServerResponse): AbortSignal {
  const cancelled = new AbortController();
  response.on('close', () => {
    if (!response.writableFinished) {
      cancelled.abort();
    }
  });
  return cancelled.signal;
}

@Injectable()
export class ProjectExportSourcesService {
  private readonly logger = new Logger(ProjectExportSourcesService.name);

  constructor(
    private readonly projectsService: ProjectsService,
    @InjectRepository(AssetEntity) private readonly assets: Repository<AssetEntity>,
    private readonly storageService: StorageService,
  ) {}

  async loadProject(projectId: string): Promise<ExportProject> {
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

    return { project, assets: new Map(assets.map((asset) => [asset.id, asset])) };
  }

  // Ghi lại mọi luồng đã mở để hủy cùng lúc khi người tải ngắt.
  openAssetStream(asset: AssetEntity, openedSources: Readable[]): Readable {
    const source = this.storageService.openObjectStream(asset.storageKey);
    openedSources.push(source);
    return source;
  }

  /*
   * Nest chỉ nghe lỗi đầu tiên của stream trả về; lỗi lặp lại (vd. R2 ngắt giữa chừng) không được làm sập
   * tiến trình. signal báo người tải đã ngắt: hủy ngay gói và các kết nối R2 thay vì để treo tới khi R2 tự cắt.
   */
  guardPackageStream(
    stream: Readable,
    openedSources: Readable[],
    signal: AbortSignal | undefined,
    label: string,
  ): void {
    stream.on('error', () => this.logger.warn(`${label}: gói xuất dừng giữa chừng`));
    const abort = () => {
      openedSources.forEach((source) => source.destroy());
      stream.destroy();
    };

    if (signal?.aborted) {
      abort();
    } else {
      signal?.addEventListener('abort', abort, { once: true });
    }
  }
}
