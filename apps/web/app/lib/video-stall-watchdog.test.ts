import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runWithStallWatchdog, VideoStallError } from './video-stall-watchdog';

function waitForAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Đã hủy', 'AbortError')), {
      once: true,
    });
  });
}

describe('runWithStallWatchdog', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('không có tiến triển quá thời hạn thì báo VideoStallError', async () => {
    const video = new EventTarget();
    const result = runWithStallWatchdog(video, new AbortController().signal, 2000, waitForAbort);
    const assertion = expect(result).rejects.toBeInstanceOf(VideoStallError);

    await vi.advanceTimersByTimeAsync(2000);
    await assertion;
  });

  it('dữ liệu vẫn về đều thì không báo treo dù chờ lâu', async () => {
    const video = new EventTarget();
    let finish: () => void = () => undefined;
    const result = runWithStallWatchdog(video, new AbortController().signal, 2000, (signal) =>
      Promise.race([
        waitForAbort(signal),
        new Promise<string>((resolve) => (finish = () => resolve('xong'))),
      ]),
    );

    for (let index = 0; index < 5; index += 1) {
      await vi.advanceTimersByTimeAsync(1500);
      video.dispatchEvent(new Event('progress'));
    }

    finish();
    await expect(result).resolves.toBe('xong');
  });

  it('người gọi hủy thì giữ nguyên lỗi hủy, không coi là treo', async () => {
    const controller = new AbortController();
    const result = runWithStallWatchdog(new EventTarget(), controller.signal, 2000, waitForAbort);

    controller.abort();

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  });
});
