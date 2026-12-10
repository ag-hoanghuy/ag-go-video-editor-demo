import type { AssetContentType, AssetKind } from '@ag-go-video-editor/shared';

interface AssetContentTypeRule {
  kind: AssetKind;
  extensions: readonly string[];
  objectExtension: string;
}

const assetContentTypeRules: Record<AssetContentType, AssetContentTypeRule> = {
  'video/mp4': { kind: 'video', extensions: ['mp4'], objectExtension: 'mp4' },
  'video/quicktime': { kind: 'video', extensions: ['mov'], objectExtension: 'mov' },
  'image/jpeg': { kind: 'image', extensions: ['jpg', 'jpeg'], objectExtension: 'jpg' },
  'image/png': { kind: 'image', extensions: ['png'], objectExtension: 'png' },
  'image/webp': { kind: 'image', extensions: ['webp'], objectExtension: 'webp' },
  'audio/mpeg': { kind: 'audio', extensions: ['mp3'], objectExtension: 'mp3' },
  'audio/wav': { kind: 'audio', extensions: ['wav'], objectExtension: 'wav' },
  'audio/mp4': { kind: 'audio', extensions: ['m4a'], objectExtension: 'm4a' },
  'audio/aac': { kind: 'audio', extensions: ['aac'], objectExtension: 'aac' },
};

export const assetContentTypes = Object.keys(assetContentTypeRules) as AssetContentType[];

export function getAssetKind(contentType: AssetContentType): AssetKind {
  return assetContentTypeRules[contentType].kind;
}

export function getAssetObjectExtension(contentType: AssetContentType): string {
  return assetContentTypeRules[contentType].objectExtension;
}

export function isFilenameMatchingContentType(
  filename: string,
  contentType: AssetContentType,
): boolean {
  const extension = filename.split('.').at(-1)?.toLowerCase() ?? '';
  return assetContentTypeRules[contentType].extensions.includes(extension);
}
