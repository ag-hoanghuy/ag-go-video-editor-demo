// Các sự kiện cho thấy thẻ video vẫn đang nhận dữ liệu hoặc vừa xong một bước.
const mediaProgressEvents = [
  'progress',
  'loadedmetadata',
  'loadeddata',
  'seeked',
  'canplay',
  'canplaythrough',
] as const;

export class VideoStallError extends Error {
  constructor() {
    super('Video không nhận thêm dữ liệu.');
    this.name = 'VideoStallError';
  }
}

// Chạy task với signal riêng; quá timeoutMs không có tiến triển thì hủy task và báo VideoStallError.
// Đo được trên R2: thỉnh thoảng một kết nối của thẻ video trả 206 rồi treo, trình duyệt không tự thử lại.
export async function runWithStallWatchdog<T>(
  video: EventTarget,
  signal: AbortSignal,
  timeoutMs: number,
  task: (taskSignal: AbortSignal) => Promise<T>,
): Promise<T> {
  const taskController = new AbortController();
  let isStalled = false;
  let stallTimer: ReturnType<typeof setTimeout> | null = null;

  const restartStallTimer = () => {
    if (stallTimer !== null) {
      clearTimeout(stallTimer);
    }

    stallTimer = setTimeout(() => {
      isStalled = true;
      taskController.abort();
    }, timeoutMs);
  };
  const forwardAbort = () => taskController.abort();

  signal.addEventListener('abort', forwardAbort, { once: true });

  for (const eventName of mediaProgressEvents) {
    video.addEventListener(eventName, restartStallTimer);
  }

  restartStallTimer();

  try {
    return await task(taskController.signal);
  } catch (error) {
    throw isStalled && !signal.aborted ? new VideoStallError() : error;
  } finally {
    if (stallTimer !== null) {
      clearTimeout(stallTimer);
    }

    signal.removeEventListener('abort', forwardAbort);

    for (const eventName of mediaProgressEvents) {
      video.removeEventListener(eventName, restartStallTimer);
    }
  }
}
