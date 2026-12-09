import type { AssetProxyStatus } from '@ag-go-video-editor/shared';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IsNull, type Repository } from 'typeorm';
import { FfmpegService } from '../ffmpeg/ffmpeg.service';
import { StorageService } from '../storage/storage.service';
import { createPreviewProxyAssetObjectKey } from './asset-object-key';
import { inspectMp4Layout, mp4LayoutProbeBytes, needsPreviewProxy } from './asset-preview-proxy';
import { AssetEntity } from './entities/asset.entity';

const proxyMaximumShortSide = 720;
const proxyMaximumBitrate = '3M';
const proxyBufferSize = '6M';

@Injectable()
export class AssetPreviewProxiesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AssetPreviewProxiesService.name);
  private readonly queuedAssetIds = new Set<string>();
  // Chạy lần lượt từng video để không chiếm hết CPU của API.
  private queueTail: Promise<void> = Promise.resolve();

  constructor(
    @InjectRepository(AssetEntity) private readonly assets: Repository<AssetEntity>,
    private readonly storageService: StorageService,
    private readonly ffmpegService: FfmpegService,
  ) {}

  onApplicationBootstrap(): void {
    void this.resumePendingProxies();
  }

  // Đánh giá bù video tải lên trước khi có proxy và tạo tiếp proxy bị dở do API khởi động lại.
  async resumePendingProxies(): Promise<void> {
    try {
      const unevaluated = await this.assets.findBy({
        kind: 'video',
        status: 'ready',
        proxyStatus: IsNull(),
      });

      for (const asset of unevaluated) {
        await this.evaluate(asset);
      }

      const pending = await this.assets.findBy({
        kind: 'video',
        status: 'ready',
        proxyStatus: 'pending',
      });

      for (const asset of pending) {
        this.enqueue(asset.id);
      }
    } catch {
      this.logger.warn('Không tiếp tục được việc tạo proxy xem trước');
    }
  }

  // Chỉ đọc phần đầu file nên trả về nhanh; việc tạo proxy chạy nền sau đó.
  async evaluate(asset: AssetEntity): Promise<void> {
    if (asset.kind !== 'video' || asset.status !== 'ready') {
      return;
    }

    try {
      const header = await this.storageService.readObjectStart(
        asset.storageKey,
        mp4LayoutProbeBytes,
      );
      const proxyStatus: AssetProxyStatus = needsPreviewProxy(
        { ...asset, sizeBytes: Number(asset.sizeBytes) },
        inspectMp4Layout(header),
      )
        ? 'pending'
        : 'not_needed';

      await this.assets.update({ id: asset.id }, { proxyStatus });
      asset.proxyStatus = proxyStatus;

      if (proxyStatus === 'pending') {
        this.enqueue(asset.id);
      }
    } catch {
      // Giữ null để lần khởi động sau đánh giá lại; web vẫn phát file gốc.
      this.logger.warn(`Asset ${asset.id}: không đánh giá được nhu cầu proxy`);
    }
  }

  private enqueue(assetId: string): void {
    if (this.queuedAssetIds.has(assetId)) {
      return;
    }

    this.queuedAssetIds.add(assetId);
    this.queueTail = this.queueTail.then(async () => {
      try {
        await this.createProxy(assetId);
      } finally {
        this.queuedAssetIds.delete(assetId);
      }
    });
  }

  private async createProxy(assetId: string): Promise<void> {
    const asset = await this.assets.findOneBy({ id: assetId });

    if (!asset || asset.status !== 'ready' || asset.proxyStatus !== 'pending') {
      return;
    }

    const startedAt = Date.now();
    let temporaryDirectory: string | null = null;

    try {
      temporaryDirectory = await mkdtemp(join(tmpdir(), 'ag-go-video-proxy-'));
      const sourcePath = join(temporaryDirectory, 'source');
      const outputPath = join(temporaryDirectory, 'proxy.mp4');
      const proxyKey = createPreviewProxyAssetObjectKey(asset.id);

      // Tải về đĩa trước: file có moov ở cuối hoặc xen kẽ kém khiến ffmpeg đọc qua HTTP phải nhảy
      // byte liên tục, mỗi lần một request tới R2 (đo được hơn 10 phút cho video 3 phút).
      await this.storageService.downloadObjectToFile(asset.storageKey, sourcePath);
      await this.ffmpegService.createPreviewProxy({
        input: sourcePath,
        outputPath,
        maximumShortSide: proxyMaximumShortSide,
        maximumBitrate: proxyMaximumBitrate,
        bufferSize: proxyBufferSize,
      });
      await this.storageService.uploadFile({
        contentType: 'video/mp4',
        filePath: outputPath,
        objectKey: proxyKey,
      });

      const result = await this.assets.update({ id: asset.id }, { proxyKey, proxyStatus: 'ready' });

      // Asset bị xóa trong lúc chuyển mã thì dọn luôn proxy vừa tải lên.
      if (!result.affected) {
        await this.storageService.deleteObject(proxyKey);
        return;
      }

      this.logger.log(
        `Asset ${asset.id}: tạo proxy xem trước xong sau ${((Date.now() - startedAt) / 1000).toFixed(1)}s`,
      );
    } catch {
      // Lỗi ffmpeg có thể chứa URL ký tạm nên không log nguyên văn.
      this.logger.warn(`Asset ${asset.id}: không tạo được proxy xem trước`);
      await this.assets.update({ id: asset.id }, { proxyStatus: 'failed' }).catch(() => undefined);
    } finally {
      if (temporaryDirectory) {
        await rm(temporaryDirectory, { recursive: true, force: true });
      }
    }
  }
}
