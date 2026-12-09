export interface HealthResponse {
  status: 'ok';
}

export type VideoContentType = 'video/mp4';
export type AssetVideoContentType = VideoContentType | 'video/quicktime';
export type AssetImageContentType = 'image/jpeg' | 'image/png' | 'image/webp';
export type AssetContentType = AssetVideoContentType | AssetImageContentType;
export type AssetKind = 'video' | 'image';
export type AssetStatus = 'uploading' | 'ready' | 'failed';
export type AssetProxyStatus = 'not_needed' | 'pending' | 'ready' | 'failed';
export type AssetUploadMode = 'single' | 'multipart';

export interface CreateAssetUploadUrlRequest {
  filename: string;
  contentType: VideoContentType;
}

export interface CreateAssetUploadSessionRequest {
  filename: string;
  contentType: AssetContentType;
  sizeBytes: number;
  fingerprint: string;
}

export interface AssetUploadSessionResponse {
  assetId: string;
  mode: AssetUploadMode;
  partSize: number;
  partCount: number;
  completedPartNumbers: number[];
  uploadUrl: string | null;
  expiresIn: number;
}

export interface CreateAssetUploadPartUrlsRequest {
  partNumbers: number[];
}

export interface AssetUploadPartUrl {
  partNumber: number;
  uploadUrl: string;
}

export interface AssetUploadPartUrlsResponse {
  parts: AssetUploadPartUrl[];
  expiresIn: number;
}

export interface AssetResponse {
  id: string;
  kind: AssetKind;
  filename: string;
  contentType: AssetContentType;
  sizeBytes: number;
  status: AssetStatus;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  videoCodec: string | null;
  contentUrl: string | null;
  thumbnailUrl: string | null;
  previewUrl: string | null;
  proxyStatus: AssetProxyStatus | null;
  createdAt: string;
}

export interface ListAssetsResponse {
  assets: AssetResponse[];
}

export interface CreateAssetUploadUrlResponse {
  assetId: string;
  objectKey: string;
  uploadUrl: string;
  expiresIn: number;
}

export interface GetAssetPlaybackUrlResponse {
  assetId: string;
  playbackUrl: string;
  expiresIn: number;
}

export interface VideoTrimInstruction {
  start: number;
  end: number;
}

export interface CreateRenderRequest {
  assetId: string;
  trim: VideoTrimInstruction;
}

export interface CreateRenderResponse {
  renderId: string;
  status: 'completed';
  outputKey: string;
}

export interface GetRenderPlaybackUrlResponse {
  renderId: string;
  playbackUrl: string;
  expiresIn: number;
}
