import type {
  AssetContentType,
  AssetKind,
  AssetProxyStatus,
  AssetResponse,
} from '@ag-go-video-editor/shared';

export type LocalMediaStatus = 'processing' | 'ready' | 'error';
export type MediaUploadStatus =
  'queued' | 'uploading' | 'finalizing' | 'uploaded' | 'paused' | 'failed' | 'interrupted';

export interface MediaUploadState {
  status: MediaUploadStatus;
  progress: number;
  errorMessage: string | null;
}

export interface LocalMediaItem {
  id: string;
  kind: AssetKind;
  name: string;
  size: number;
  contentType: AssetContentType;
  // null khi mục được nạp lại từ máy chủ: trình duyệt không còn giữ tệp gốc.
  file: File | null;
  // Video nặng từ máy chủ phát bằng proxy nhẹ nếu đã có; tệp vừa nhập phát bằng blob local.
  objectUrl: string;
  duration: number | null;
  // Kích thước gốc để tính khung chọn trên xem trước; null khi chưa đọc được.
  width: number | null;
  height: number | null;
  thumbnailUrl: string | null;
  status: LocalMediaStatus;
  errorMessage: string | null;
  assetId: string | null;
  proxyStatus: AssetProxyStatus | null;
  upload: MediaUploadState;
}

const mediaContentTypesByExtension: Record<string, AssetContentType> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
};

// Trình duyệt/hệ điều hành báo kiểu âm thanh bằng nhiều tên khác nhau cho cùng một định dạng.
const contentTypeAliases: Record<string, AssetContentType> = {
  'audio/mp3': 'audio/mpeg',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/x-aac': 'audio/aac',
};

export const mediaFileAccept =
  'video/mp4,video/quicktime,image/jpeg,image/png,image/webp,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,.mp4,.mov,.jpg,.jpeg,.png,.webp,.mp3,.wav,.m4a,.aac';

const thumbnailWidth = 320;
const thumbnailQuality = 0.82;

function createAbortError(): DOMException {
  return new DOMException('Đã hủy xử lý video.', 'AbortError');
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw createAbortError();
  }
}

function waitForVideoEvent(
  video: HTMLVideoElement,
  eventName: 'loadedmetadata' | 'seeked',
  signal: AbortSignal,
  errorMessage: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener(eventName, handleSuccess);
      video.removeEventListener('error', handleError);
      signal.removeEventListener('abort', handleAbort);
    };

    const handleSuccess = () => {
      cleanup();
      resolve();
    };

    const handleError = () => {
      cleanup();
      reject(new Error(errorMessage));
    };

    const handleAbort = () => {
      cleanup();
      reject(createAbortError());
    };

    if (signal.aborted) {
      handleAbort();
      return;
    }

    video.addEventListener(eventName, handleSuccess, { once: true });
    video.addEventListener('error', handleError, { once: true });
    signal.addEventListener('abort', handleAbort, { once: true });
  });
}

function releaseVideo(video: HTMLVideoElement): void {
  video.pause();
  video.removeAttribute('src');
  video.load();
}

function canvasToBlob(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (signal.aborted) {
          reject(createAbortError());
          return;
        }

        if (!blob) {
          reject(new Error('Không thể tạo ảnh xem trước cho video này.'));
          return;
        }

        resolve(blob);
      },
      'image/jpeg',
      thumbnailQuality,
    );
  });
}

export function getMediaContentType(file: File): AssetContentType | null {
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
  const contentType = mediaContentTypesByExtension[extension] ?? null;

  const reportedType = contentTypeAliases[file.type] ?? file.type;

  // Một số hệ điều hành để trống file.type; khi có thì phải khớp với đuôi tệp.
  return contentType && (file.type === '' || reportedType === contentType) ? contentType : null;
}

const interruptedUploadMessage = 'Tải lên chưa xong. Chọn lại đúng tệp này để tải tiếp.';
const failedUploadMessage = 'Tệp tải lên không hợp lệ. Hãy xóa và tải lại.';

export function createLibraryMediaItem(asset: AssetResponse): LocalMediaItem {
  const contentUrl = asset.contentUrl ?? '';
  const isReady = asset.status === 'ready' && contentUrl !== '';
  const thumbnailUrl =
    asset.kind === 'image' ? contentUrl : asset.kind === 'audio' ? null : asset.thumbnailUrl;
  // Máy chủ đã có thời lượng và thumbnail thì không cần mở video trong trình duyệt để tạo lại.
  const needsBrowserProcessing =
    asset.kind === 'video' && (asset.durationSeconds === null || !asset.thumbnailUrl);

  return {
    id: asset.id,
    kind: asset.kind,
    name: asset.filename,
    size: asset.sizeBytes,
    contentType: asset.contentType,
    file: null,
    objectUrl: asset.previewUrl ?? contentUrl,
    duration: asset.durationSeconds,
    width: asset.width,
    height: asset.height,
    thumbnailUrl: isReady ? thumbnailUrl : null,
    status: isReady ? (needsBrowserProcessing ? 'processing' : 'ready') : 'error',
    errorMessage: null,
    assetId: asset.id,
    proxyStatus: asset.proxyStatus,
    upload: isReady
      ? { status: 'uploaded', progress: 100, errorMessage: null }
      : asset.status === 'uploading'
        ? { status: 'interrupted', progress: 0, errorMessage: interruptedUploadMessage }
        : { status: 'failed', progress: 0, errorMessage: failedUploadMessage },
  };
}

export function getMediaKind(contentType: AssetContentType): AssetKind {
  if (contentType.startsWith('image/')) {
    return 'image';
  }

  return contentType.startsWith('audio/') ? 'audio' : 'video';
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export function getLocalMediaErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Không thể xử lý video này.';
}

export interface LocalVideoMetadata {
  duration: number;
  width: number | null;
  height: number | null;
}

export async function readLocalVideoMetadata(
  objectUrl: string,
  signal: AbortSignal,
): Promise<LocalVideoMetadata> {
  throwIfAborted(signal);

  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;

  try {
    const metadataLoaded = waitForVideoEvent(
      video,
      'loadedmetadata',
      signal,
      'Không thể đọc thông tin video.',
    );

    video.src = objectUrl;
    video.load();
    await metadataLoaded;

    if (!Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error('Thời lượng video không hợp lệ.');
    }

    return {
      duration: video.duration,
      width: video.videoWidth || null,
      height: video.videoHeight || null,
    };
  } finally {
    releaseVideo(video);
  }
}

export async function createLocalVideoThumbnail(
  objectUrl: string,
  duration: number,
  signal: AbortSignal,
): Promise<Blob> {
  throwIfAborted(signal);

  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;

  try {
    const metadataLoaded = waitForVideoEvent(
      video,
      'loadedmetadata',
      signal,
      'Không thể tải video để tạo ảnh xem trước.',
    );

    video.src = objectUrl;
    video.load();
    await metadataLoaded;

    const thumbnailTime = Math.min(duration * 0.1, 1);
    const seekCompleted = waitForVideoEvent(
      video,
      'seeked',
      signal,
      'Không thể lấy khung hình xem trước.',
    );

    video.currentTime = thumbnailTime;
    await seekCompleted;
    throwIfAborted(signal);

    if (video.videoWidth <= 0 || video.videoHeight <= 0) {
      throw new Error('Kích thước video không hợp lệ.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = thumbnailWidth;
    canvas.height = Math.max(
      1,
      Math.round((thumbnailWidth * video.videoHeight) / video.videoWidth),
    );

    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Trình duyệt không hỗ trợ tạo ảnh xem trước.');
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await canvasToBlob(canvas, signal);
  } finally {
    releaseVideo(video);
  }
}

export function formatMediaDuration(duration: number | null): string {
  if (duration === null || !Number.isFinite(duration)) {
    return '--:--';
  }

  const totalSeconds = Math.max(0, Math.floor(duration));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':');
  }

  return [minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':');
}

export function formatMediaFileSize(size: number): string {
  if (size < 1024) {
    return `${size} B`;
  }

  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = size / 1024;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const fractionDigits = value >= 10 ? 1 : 2;
  return `${value.toFixed(fractionDigits)} ${units[unitIndex]}`;
}

export function readLocalImageSize(objectUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error('Không đọc được kích thước ảnh.'));
    image.src = objectUrl;
  });
}
