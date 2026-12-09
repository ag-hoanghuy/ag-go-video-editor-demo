const assetObjectPrefix = 'video-editor-demo/assets';

export function createOriginalAssetObjectKey(assetId: string, extension = 'mp4'): string {
  return `${assetObjectPrefix}/${assetId}/original.${extension}`;
}
