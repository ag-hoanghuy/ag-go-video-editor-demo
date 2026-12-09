import { describe, expect, it, vi } from 'vitest';
import { runUploadPartQueue } from './media-upload';

class RetryableError extends Error {}

const noWait = vi.fn<(milliseconds: number, signal: AbortSignal) => Promise<void>>(
  async () => undefined,
);

function createQueueOptions(uploadPart: (partNumber: number) => Promise<void>) {
  return {
    partNumbers: [1, 2, 3, 4, 5, 6],
    concurrency: 3,
    maximumAttempts: 3,
    uploadPart,
    isRetryable: (error: unknown) => error instanceof RetryableError,
    wait: noWait,
    signal: new AbortController().signal,
  };
}

describe('runUploadPartQueue', () => {
  it('tải mọi phần, không vượt quá số luồng song song', async () => {
    let active = 0;
    let peak = 0;
    const uploaded: number[] = [];

    await runUploadPartQueue(
      createQueueOptions(async (partNumber) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 1));
        uploaded.push(partNumber);
        active -= 1;
      }),
    );

    expect(uploaded.sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(peak).toBe(3);
  });

  it('thử lại riêng phần bị lỗi mạng với độ trễ tăng dần', async () => {
    const attempts = new Map<number, number>();
    noWait.mockClear();

    await runUploadPartQueue(
      createQueueOptions(async (partNumber) => {
        const attempt = (attempts.get(partNumber) ?? 0) + 1;
        attempts.set(partNumber, attempt);

        if (partNumber === 4 && attempt < 3) {
          throw new RetryableError('mạng chập chờn');
        }
      }),
    );

    expect(attempts.get(4)).toBe(3);
    expect(attempts.get(1)).toBe(1);
    expect(noWait.mock.calls.map(([delay]) => delay)).toEqual([1000, 2000]);
  });

  it('dừng ngay khi lỗi không thể thử lại hoặc đã hết lượt', async () => {
    await expect(
      runUploadPartQueue(
        createQueueOptions(async (partNumber) => {
          if (partNumber === 2) {
            throw new Error('bị từ chối');
          }
        }),
      ),
    ).rejects.toThrow('bị từ chối');

    await expect(
      runUploadPartQueue(
        createQueueOptions(async () => {
          throw new RetryableError('mất mạng');
        }),
      ),
    ).rejects.toThrow('mất mạng');
  });

  it('không bắt đầu phần mới sau khi người dùng dừng tải lên', async () => {
    const controller = new AbortController();
    const uploaded: number[] = [];

    await expect(
      runUploadPartQueue({
        ...createQueueOptions(async (partNumber) => {
          uploaded.push(partNumber);

          if (partNumber === 1) {
            controller.abort();
          }
        }),
        concurrency: 1,
        signal: controller.signal,
      }),
    ).rejects.toThrow('Đã dừng tải lên.');
    expect(uploaded).toEqual([1]);
  });
});
