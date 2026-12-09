import type { AssetResponse } from '@ag-go-video-editor/shared';
import type { AssetEntity } from './entities/asset.entity';

export function toAssetResponse(asset: AssetEntity, contentUrl: string | null): AssetResponse {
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
    createdAt: asset.createdAt.toISOString(),
  };
}
