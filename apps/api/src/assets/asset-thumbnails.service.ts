import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IsNull, type Repository } from 'typeorm';
import { FfmpegService } from '../ffmpeg/ffmpeg.service';
import { StorageService } from '../storage/storage.service';
import { createThumbnailAssetObjectKey } from './asset-object-key';
import { AssetEntity } from './entities/asset.entity';

const thumbnailMaximumSize = 480;
const thumbnailMaximumSeconds = 1;

@Injectable()
export class AssetThumbnailsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AssetThumbnailsService.name);

  constructor(
    @InjectRepository(AssetEntity) private readonly assets: Repository<AssetEntity>,
    private readonly storageService: StorageService,
    private readonly ffmpegService: FfmpegService,
  ) {}

  // Tạo bù cho video tải lên trước khi có thumbnail; chạy nền để không chặn API khởi động.
  onApplicationBootstrap(): void {
    void this.backfillMissingThumbnails();
  }

  async backfillMissingThumbnails(): Promise<void> {
    try {
      const assets = await this.assets.findBy({
        kind: 'video',
        status: 'ready',
        thumbnailKey: IsNull(),
      });

      for (const asset of assets) {
        await this.createThumbnail(asset);
      }
    } catch {
      this.logger.warn('Không tạo bù được thumbnail cho thư viện');
    }
  }

  // Lỗi tạo thumbnail không làm hỏng asset: web tự tạo ảnh xem trước khi thiếu thumbnailUrl.
  async createThumbnail(asset: AssetEntity): Promise<void> {
    if (asset.kind !== 'video' || asset.status !== 'ready') {
      return;
    }

    let temporaryDirectory: string | null = null;

    try {
      temporaryDirectory = await mkdtemp(join(tmpdir(), 'ag-go-video-thumbnail-'));
      const outputPath = join(temporaryDirectory, 'thumbnail.jpg');
      const source = await this.storageService.createPresignedGetUrl(asset.storageKey);
      const thumbnailKey = createThumbnailAssetObjectKey(asset.id);

      await this.ffmpegService.extractVideoThumbnail({
        input: source.url,
        outputPath,
        atSeconds: Math.min((asset.durationSeconds ?? 0) * 0.1, thumbnailMaximumSeconds),
        maximumSize: thumbnailMaximumSize,
      });
      await this.storageService.uploadFile({
        contentType: 'image/jpeg',
        filePath: outputPath,
        objectKey: thumbnailKey,
      });
      // update thay vì save: asset bị xóa trong lúc tạo bù thì không bị chèn lại.
      await this.assets.update({ id: asset.id }, { thumbnailKey });
      asset.thumbnailKey = thumbnailKey;
    } catch {
      // Lỗi ffmpeg có thể chứa URL ký tạm nên không log nguyên văn.
      this.logger.warn(`Asset ${asset.id}: không tạo được thumbnail`);
    } finally {
      if (temporaryDirectory) {
        await rm(temporaryDirectory, { recursive: true, force: true });
      }
    }
  }
}
