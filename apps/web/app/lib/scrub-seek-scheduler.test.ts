import { describe, expect, it, vi } from 'vitest';
import { createScrubSeekScheduler } from './scrub-seek-scheduler';

interface ScrubTarget {
  timelineTime: number;
  clipId: string;
  mediaId: string;
  objectUrl: string;
  sourceTime: number;
}

function createTarget(overrides: Partial<ScrubTarget> = {}): ScrubTarget {
  return {
    timelineTime: 3,
    clipId: 'clip-a',
    mediaId: 'media-a',
    objectUrl: 'blob:media-a',
    sourceTime: 3,
    ...overrides,
  };
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

const areTargetsEqual = (left: ScrubTarget, right: ScrubTarget) =>
  left.timelineTime === right.timelineTime &&
  left.clipId === right.clipId &&
  left.mediaId === right.mediaId &&
  left.objectUrl === right.objectUrl &&
  left.sourceTime === right.sourceTime;

describe('createScrubSeekScheduler', () => {
  it('starts immediately while idle', () => {
    const target = createTarget();
    const startSeek = vi.fn(() => Promise.resolve());
    const scheduler = createScrubSeekScheduler(startSeek, areTargetsEqual);

    scheduler.request(target);

    expect(startSeek).toHaveBeenCalledExactlyOnceWith(target);
  });

  it('does not start a duplicate seek for the same in-flight target', async () => {
    const inFlightSeek = createDeferred<void>();
    const target = createTarget();
    const startSeek = vi.fn(() => inFlightSeek.promise);
    const scheduler = createScrubSeekScheduler(startSeek, areTargetsEqual);

    scheduler.request(target);
    scheduler.request(createTarget());

    expect(startSeek).toHaveBeenCalledTimes(1);
    inFlightSeek.resolve();
    await Promise.resolve();
    scheduler.request(target);

    expect(startSeek).toHaveBeenCalledTimes(1);
  });

  it('holds one in-flight seek and drops intermediate targets for the latest', async () => {
    const firstSeek = createDeferred<void>();
    const latestSeek = createDeferred<void>();
    const firstTarget = createTarget({ sourceTime: 3 });
    const intermediateTarget = createTarget({ sourceTime: 3.5 });
    const latestTarget = createTarget({ sourceTime: 4.8 });
    const startSeek = vi
      .fn<(target: ScrubTarget) => Promise<void>>()
      .mockReturnValueOnce(firstSeek.promise)
      .mockReturnValueOnce(latestSeek.promise);
    const scheduler = createScrubSeekScheduler(startSeek, areTargetsEqual);

    scheduler.request(firstTarget);
    scheduler.request(intermediateTarget);
    scheduler.request(latestTarget);

    expect(startSeek).toHaveBeenCalledTimes(1);
    firstSeek.resolve();
    await Promise.resolve();

    expect(startSeek).toHaveBeenCalledTimes(2);
    expect(startSeek).toHaveBeenLastCalledWith(latestTarget);

    latestSeek.resolve();
    await Promise.resolve();
    scheduler.request(latestTarget);

    expect(startSeek).toHaveBeenCalledTimes(2);
  });

  it('distinguishes targets by clip and media identity', async () => {
    const firstSeek = createDeferred<void>();
    const secondSeek = createDeferred<void>();
    const firstTarget = createTarget({ sourceTime: 5 });
    const otherMediaTarget = createTarget({
      clipId: 'clip-b',
      mediaId: 'media-b',
      objectUrl: 'blob:media-b',
      sourceTime: 5,
    });
    const startSeek = vi
      .fn<(target: ScrubTarget) => Promise<void>>()
      .mockReturnValueOnce(firstSeek.promise)
      .mockReturnValueOnce(secondSeek.promise);
    const scheduler = createScrubSeekScheduler(startSeek, areTargetsEqual);

    scheduler.request(firstTarget);
    scheduler.request(otherMediaTarget);
    firstSeek.resolve();
    await Promise.resolve();

    expect(startSeek).toHaveBeenLastCalledWith(otherMediaTarget);
    secondSeek.resolve();
    await Promise.resolve();
  });

  it('keeps the final requested target and processes it after the current seek', async () => {
    const firstSeek = createDeferred<void>();
    const finalSeek = createDeferred<void>();
    const firstTarget = createTarget({ sourceTime: 7.1 });
    const finalTarget = createTarget({ timelineTime: 7.235, sourceTime: 7.235 });
    const startSeek = vi
      .fn<(target: ScrubTarget) => Promise<void>>()
      .mockReturnValueOnce(firstSeek.promise)
      .mockReturnValueOnce(finalSeek.promise);
    const scheduler = createScrubSeekScheduler(startSeek, areTargetsEqual);

    scheduler.request(firstTarget);
    scheduler.request(finalTarget);
    firstSeek.resolve();
    await Promise.resolve();

    expect(startSeek).toHaveBeenLastCalledWith(finalTarget);
    finalSeek.resolve();
    await Promise.resolve();
  });

  it('drops pending targets on reset and ignores stale completion', async () => {
    const inFlightSeek = createDeferred<void>();
    const staleTarget = createTarget();
    const startSeek = vi.fn(() => inFlightSeek.promise);
    const scheduler = createScrubSeekScheduler(startSeek, areTargetsEqual);

    scheduler.request(staleTarget);
    scheduler.reset();
    inFlightSeek.resolve();
    await Promise.resolve();

    expect(startSeek).toHaveBeenCalledExactlyOnceWith(staleTarget);
  });

  it('does not report errors from an operation invalidated by reset', async () => {
    const inFlightSeek = createDeferred<void>();
    const onError = vi.fn();
    const scheduler = createScrubSeekScheduler(
      () => inFlightSeek.promise,
      areTargetsEqual,
      onError,
    );

    scheduler.request(createTarget());
    scheduler.reset();
    inFlightSeek.reject(new DOMException('Aborted', 'AbortError'));
    await Promise.resolve();

    expect(onError).not.toHaveBeenCalled();
  });

  it('starts only the latest target after a reset operation settles', async () => {
    const staleSeek = createDeferred<void>();
    const latestSeek = createDeferred<void>();
    const staleTarget = createTarget({ mediaId: 'media-a' });
    const latestTarget = createTarget({
      clipId: 'clip-c',
      mediaId: 'media-c',
      objectUrl: 'blob:media-c',
    });
    const startSeek = vi
      .fn<(target: ScrubTarget) => Promise<void>>()
      .mockReturnValueOnce(staleSeek.promise)
      .mockReturnValueOnce(latestSeek.promise);
    const scheduler = createScrubSeekScheduler(startSeek, areTargetsEqual);

    scheduler.request(staleTarget);
    scheduler.reset();
    scheduler.request(latestTarget);

    expect(startSeek).toHaveBeenCalledTimes(1);
    staleSeek.resolve();
    await Promise.resolve();

    expect(startSeek).toHaveBeenCalledTimes(2);
    expect(startSeek).toHaveBeenLastCalledWith(latestTarget);

    latestSeek.resolve();
    await Promise.resolve();
  });

  it('restarts the same target requested after an in-flight operation was reset', async () => {
    const staleSeek = createDeferred<void>();
    const currentSeek = createDeferred<void>();
    const target = createTarget();
    const startSeek = vi
      .fn<(requestedTarget: ScrubTarget) => Promise<void>>()
      .mockReturnValueOnce(staleSeek.promise)
      .mockReturnValueOnce(currentSeek.promise);
    const scheduler = createScrubSeekScheduler(startSeek, areTargetsEqual);

    scheduler.request(target);
    scheduler.reset();
    scheduler.request(target);
    staleSeek.reject(new DOMException('Aborted', 'AbortError'));
    await Promise.resolve();

    expect(startSeek).toHaveBeenCalledTimes(2);
    expect(startSeek).toHaveBeenLastCalledWith(target);

    currentSeek.resolve();
    await Promise.resolve();
  });
});
