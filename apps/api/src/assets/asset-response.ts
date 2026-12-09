import type { AssetResponse } from '@ag-go-video-editor/shared';
import type { StorageService } from '../storage/storage.service';
import type { AssetEntity } from './entities/asset.entity';

export async function createAssetResponse(
  asset: AssetEntity,
  storageService: StorageService,
): Promise<AssetResponse> {
  const isReady = asset.status === 'ready';
  const [contentUrl, thumbnailUrl] = await Promise.all([
    isReady ? storageService.createPresignedContentUrl(asset.storageKey) : null,
    isReady && asset.thumbnailKey
      ? storageService.createPresignedContentUrl(asset.thumbnailKey)
      : null,
  ]);

  return {
    id: asset.id,
    kind: asset.kind,
    filename: asset.filename,
    contentType: asset.contentType,
    sizeBytes: Number(asset.sizeBytes),
    status: asset.status,
    durationSeconds: asset.durationSeconds,
    width: asset.width,
    height: asset.height,
    videoCodec: asset.videoCodec,
    contentUrl,
    thumbnailUrl,
    createdAt: asset.createdAt.toISOString(),
  };
}
