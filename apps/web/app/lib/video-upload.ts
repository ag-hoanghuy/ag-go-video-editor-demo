import type { VideoContentType } from '@ag-go-video-editor/shared';

const videoContentType: VideoContentType = 'video/mp4';

interface PutBlobOptions {
  contentType: string | null;
  onProgress: (loadedBytes: number) => void;
  signal?: AbortSignal;
}

export class StorageUploadError extends Error {
  constructor(
    message: string,
    // null khi lỗi mạng, chưa nhận được phản hồi từ kho lưu trữ.
    readonly status: number | null,
  ) {
    super(message);
  }

  get retryable(): boolean {
    return this.status === null || this.status >= 500 || this.status === 408 || this.status === 429;
  }
}

export function putBlobToUrl(
  uploadUrl: string,
  blob: Blob,
  options: PutBlobOptions,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const handleAbort = () => request.abort();

    if (options.signal?.aborted) {
      reject(new DOMException('Quá trình tải file lên đã bị hủy.', 'AbortError'));
      return;
    }

    options.signal?.addEventListener('abort', handleAbort, { once: true });
    const cleanup = () => options.signal?.removeEventListener('abort', handleAbort);

    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) {
        options.onProgress(event.loaded);
      }
    });
    request.addEventListener('load', () => {
      cleanup();

      if (request.status >= 200 && request.status < 300) {
        resolve();
        return;
      }

      reject(
        new StorageUploadError('Dịch vụ lưu trữ từ chối tệp. Vui lòng thử lại.', request.status),
      );
    });
    request.addEventListener('error', () => {
      cleanup();
      reject(
        new StorageUploadError('Không thể tải file lên. Hãy kiểm tra kết nối và thử lại.', null),
      );
    });
    request.addEventListener('abort', () => {
      cleanup();
      reject(new DOMException('Quá trình tải file lên đã bị hủy.', 'AbortError'));
    });

    request.open('PUT', uploadUrl);

    if (options.contentType) {
      request.setRequestHeader('Content-Type', options.contentType);
    }

    request.send(blob);
  });
}

export async function uploadVideoToR2(
  file: File,
  uploadUrl: string,
  onProgress: (progress: number) => void,
): Promise<void> {
  try {
    await putBlobToUrl(uploadUrl, file, {
      contentType: videoContentType,
      onProgress: (loadedBytes) => {
        if (file.size > 0) {
          onProgress(Math.round((loadedBytes / file.size) * 100));
        }
      },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('Quá trình tải file lên đã bị hủy.');
    }

    if (error instanceof StorageUploadError && error.status !== null) {
      throw new Error('Dịch vụ lưu trữ từ chối video nguồn. Vui lòng thử lại.');
    }

    throw new Error('Không thể tải video nguồn lên. Hãy kiểm tra kết nối và thử lại.');
  }
}
