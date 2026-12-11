'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import type { LocalMediaItem } from '../lib/local-media';
import { createScrubSeekScheduler, type ScrubSeekScheduler } from '../lib/scrub-seek-scheduler';
import {
  getNextTimelinePlaybackPosition,
  getTimelinePlaybackPosition,
  getTimelineTimeFromPlaybackSource,
  hasReachedTimelineClipEnd,
} from '../lib/timeline-playback';
import {
  clampTimelineTime,
  getTimelineClipDuration,
  getTimelineClipSpeed,
  getTimelineClipStart,
  getTimelineDuration,
} from '../lib/timeline';
import { getClipAudioGain } from '../lib/timeline-audio';
import {
  areTimelineSegmentsEquivalent,
  type TimelinePlaybackSegment,
} from '../lib/timeline-tracks';
import { runWithStallWatchdog, VideoStallError } from '../lib/video-stall-watchdog';

export type PreviewControlMode = 'library' | 'timeline';
export type PreviewPlayerIndex = 0 | 1;

export interface LocalVideoPreviewTarget {
  mediaId: string;
  objectUrl: string;
  mode: PreviewControlMode;
  requestVersion: number;
  sourceTime: number | null;
}

export interface UseLocalVideoPreviewOptions {
  // Chuỗi đoạn phát đã làm phẳng từ các track: video, ảnh hoặc khoảng trống.
  clips: TimelinePlaybackSegment[];
  currentTimelineTime: number;
  isPlaying: boolean;
  mediaItems: LocalMediaItem[];
  target: LocalVideoPreviewTarget | null;
  onIsPlayingChange: (isPlaying: boolean) => void;
  onPlaybackError: (message: string | null) => void;
  onTimelineTimeChange: (time: number) => void;
}

interface PreviewPlayerSlot {
  mediaId: string | null;
  objectUrl: string | null;
}

// Đoạn ảnh/khoảng trống không có video nên chạy theo đồng hồ.
interface PlaybackClock {
  startedAt: number;
  startTimelineTime: number;
}

interface PlaybackContext {
  clipId: string;
  clipIndex: number;
  generation: number;
  playerIndex: PreviewPlayerIndex;
  clock: PlaybackClock | null;
}

interface PreparedPlayer {
  playerIndex: PreviewPlayerIndex;
  video: HTMLVideoElement;
}

interface PreloadedClip {
  clipId: string;
  clipIndex: number;
  generation: number;
  preparation: Promise<PreparedPlayer>;
}

interface TimelineScrubTarget {
  timelineTime: number;
  clipId: string;
  mediaId: string;
  objectUrl: string;
  sourceTime: number;
}

interface ScrubSourceContext {
  mediaId: string;
  objectUrl: string;
  generation: number;
  controller: AbortController;
}

const sourceTimeTolerance = 0.0005;
const clockSegmentEndEpsilon = 0.001;
const videoStallTimeoutMs = 2000;
const maximumVideoStallReloads = 2;

function areScrubTargetsEqual(left: TimelineScrubTarget, right: TimelineScrubTarget): boolean {
  return (
    left.timelineTime === right.timelineTime &&
    left.clipId === right.clipId &&
    left.mediaId === right.mediaId &&
    left.objectUrl === right.objectUrl &&
    left.sourceTime === right.sourceTime
  );
}

function areScrubTargetSourcesEqual(
  left: TimelineScrubTarget,
  right: TimelineScrubTarget,
): boolean {
  return left.mediaId === right.mediaId && left.objectUrl === right.objectUrl;
}

function createAbortError(): DOMException {
  return new DOMException('Đã hủy cập nhật xem trước.', 'AbortError');
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw createAbortError();
  }
}

function waitForVideoEvent(
  video: HTMLVideoElement,
  eventName: 'canplay' | 'loadedmetadata' | 'seeked',
  signal: AbortSignal,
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
      reject(new Error('Không thể tải video xem trước.'));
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

async function waitForLoadedMetadata(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
  throwIfAborted(signal);

  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
    return;
  }

  await waitForVideoEvent(video, 'loadedmetadata', signal);
}

async function seekVideo(
  video: HTMLVideoElement,
  sourceTime: number,
  signal: AbortSignal,
): Promise<void> {
  throwIfAborted(signal);

  if (Math.abs(video.currentTime - sourceTime) < sourceTimeTolerance) {
    return;
  }

  const seekCompleted = waitForVideoEvent(video, 'seeked', signal);
  video.currentTime = sourceTime;
  await seekCompleted;
}

async function waitForPlayableData(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
  throwIfAborted(signal);

  if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
    return;
  }

  await waitForVideoEvent(video, 'canplay', signal);
}

function getOtherPlayerIndex(playerIndex: PreviewPlayerIndex): PreviewPlayerIndex {
  return playerIndex === 0 ? 1 : 0;
}

function releaseVideo(video: HTMLVideoElement): void {
  video.pause();
  video.removeAttribute('src');
  video.load();
}

function isClockSegment(segment: TimelinePlaybackSegment): boolean {
  return segment.kind !== 'video';
}

function getClockTimelineTime(clock: PlaybackClock): number {
  return clock.startTimelineTime + (performance.now() - clock.startedAt) / 1000;
}

// Clip track chính: tốc độ phát (trình duyệt giữ cao độ giọng), tắt tiếng theo track, âm lượng nhân fade.
function applySegmentPlayback(video: HTMLVideoElement, segment: TimelinePlaybackSegment): void {
  const speed = getTimelineClipSpeed(segment);

  if (video.playbackRate !== speed) {
    video.playbackRate = speed;
  }

  video.muted = segment.muted;
  video.volume = getClipAudioGain(segment, video.currentTime);
}

function getPlaybackErrorMessage(error: unknown): string {
  return error instanceof DOMException && error.name === 'NotAllowedError'
    ? 'Trình duyệt đã chặn phát video. Hãy bấm Phát lại.'
    : 'Không thể phát video trên dòng thời gian.';
}

export function useLocalVideoPreview(
  playerRefs: readonly [RefObject<HTMLVideoElement | null>, RefObject<HTMLVideoElement | null>],
  options: UseLocalVideoPreviewOptions,
): {
  activePlayerIndex: PreviewPlayerIndex;
  beginTimelineScrub: () => void;
  cancelTimelineScrub: () => void;
  endTimelineScrub: (timelineTime: number) => void;
  playTimeline: () => Promise<void>;
  pauseTimelinePlayback: () => number;
  requestTimelineScrub: (timelineTime: number) => void;
} {
  const [activePlayerIndex, setActivePlayerIndex] = useState<PreviewPlayerIndex>(0);
  const activePlayerIndexRef = useRef<PreviewPlayerIndex>(0);
  const animationFrameRef = useRef<number | null>(null);
  const asyncControllerRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);
  const isMountedRef = useRef(true);
  const optionsRef = useRef(options);
  const playbackContextRef = useRef<PlaybackContext | null>(null);
  const playbackRequestedRef = useRef(false);
  const playerRefsRef = useRef(playerRefs);
  const playerSlotsRef = useRef<[PreviewPlayerSlot, PreviewPlayerSlot]>([
    { mediaId: null, objectUrl: null },
    { mediaId: null, objectUrl: null },
  ]);
  const preloadedClipRef = useRef<PreloadedClip | null>(null);
  const scrubOwnedRef = useRef(false);
  const scrubSessionActiveRef = useRef(false);
  const latestScrubTargetRef = useRef<TimelineScrubTarget | null>(null);
  const scrubSchedulerRef = useRef<ScrubSeekScheduler<TimelineScrubTarget> | null>(null);
  const scrubSourceGenerationRef = useRef(0);
  const scrubSourceContextRef = useRef<ScrubSourceContext | null>(null);
  const scrubUiFrameRef = useRef<number | null>(null);
  const pendingScrubUiTimeRef = useRef<number | null>(null);

  useEffect(() => {
    optionsRef.current = options;
    playerRefsRef.current = playerRefs;
  });

  const getPlayer = useCallback((playerIndex: PreviewPlayerIndex) => {
    return playerRefsRef.current[playerIndex].current;
  }, []);

  const cancelAnimationFrameLoop = useCallback(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
  }, []);

  const invalidateAsyncOperations = useCallback(() => {
    asyncControllerRef.current?.abort();
    asyncControllerRef.current = null;
    generationRef.current += 1;
    preloadedClipRef.current = null;
    return generationRef.current;
  }, []);

  const pausePlayers = useCallback(() => {
    getPlayer(0)?.pause();
    getPlayer(1)?.pause();
  }, [getPlayer]);

  const showPlayer = useCallback((playerIndex: PreviewPlayerIndex) => {
    activePlayerIndexRef.current = playerIndex;

    if (isMountedRef.current) {
      setActivePlayerIndex(playerIndex);
    }
  }, []);

  const choosePlayerForMedia = useCallback(
    (mediaId: string, objectUrl: string): PreviewPlayerIndex => {
      const activeIndex = activePlayerIndexRef.current;
      const standbyIndex = getOtherPlayerIndex(activeIndex);
      const activeSlot = playerSlotsRef.current[activeIndex];
      const standbySlot = playerSlotsRef.current[standbyIndex];

      if (activeSlot.mediaId === mediaId && activeSlot.objectUrl === objectUrl) {
        return activeIndex;
      }

      if (standbySlot.mediaId === mediaId && standbySlot.objectUrl === objectUrl) {
        return standbyIndex;
      }

      return standbyIndex;
    },
    [],
  );

  const preparePlayer = useCallback(
    async (
      playerIndex: PreviewPlayerIndex,
      mediaId: string,
      objectUrl: string,
      sourceTime: number | null,
      signal: AbortSignal,
    ): Promise<PreparedPlayer> => {
      const video = getPlayer(playerIndex);

      if (!video) {
        throw new Error('Không tìm thấy trình phát video.');
      }

      const slot = playerSlotsRef.current[playerIndex];
      const sourceChanged =
        slot.mediaId !== mediaId || slot.objectUrl !== objectUrl || video.error !== null;

      video.pause();
      video.preload = 'auto';

      if (sourceChanged) {
        slot.mediaId = mediaId;
        slot.objectUrl = objectUrl;
        video.src = objectUrl;
        video.load();
      }

      for (let stallReloads = 0; ; stallReloads += 1) {
        try {
          await runWithStallWatchdog(video, signal, videoStallTimeoutMs, async (stageSignal) => {
            await waitForLoadedMetadata(video, stageSignal);
            throwIfAborted(stageSignal);

            if (sourceTime !== null) {
              await seekVideo(video, sourceTime, stageSignal);
            }

            await waitForPlayableData(video, stageSignal);
          });
          throwIfAborted(signal);
          return { playerIndex, video };
        } catch (error) {
          // Kết nối treo thì nạp lại cùng nguồn: trình duyệt mở request mới và thường phục hồi ngay.
          if (error instanceof VideoStallError && stallReloads < maximumVideoStallReloads) {
            video.load();
            continue;
          }

          if (!isAbortError(error) && slot.mediaId === mediaId && slot.objectUrl === objectUrl) {
            releaseVideo(video);
            slot.mediaId = null;
            slot.objectUrl = null;
          }

          throw error;
        }
      }
    },
    [getPlayer],
  );

  const findMedia = useCallback((mediaId: string | null) => {
    return optionsRef.current.mediaItems.find((media) => media.id === mediaId) ?? null;
  }, []);

  const deriveTimelineScrubTarget = useCallback((timelineTime: number) => {
    const { clips, mediaItems } = optionsRef.current;
    const position = getTimelinePlaybackPosition(
      clips,
      timelineTime,
      new Map(mediaItems.map((media) => [media.id, media.duration])),
    );

    if (!position || isClockSegment(position.clip)) {
      return null;
    }

    const media = mediaItems.find((item) => item.id === position.clip.mediaId);

    if (!media) {
      return null;
    }

    return {
      timelineTime: position.timelineTime,
      clipId: position.clip.id,
      mediaId: media.id,
      objectUrl: media.objectUrl,
      sourceTime: position.sourceTime,
    } satisfies TimelineScrubTarget;
  }, []);

  const getScrubSourceContext = useCallback((target: TimelineScrubTarget) => {
    const currentContext = scrubSourceContextRef.current;

    if (
      currentContext?.mediaId === target.mediaId &&
      currentContext.objectUrl === target.objectUrl &&
      !currentContext.controller.signal.aborted
    ) {
      return currentContext;
    }

    currentContext?.controller.abort();
    const context: ScrubSourceContext = {
      mediaId: target.mediaId,
      objectUrl: target.objectUrl,
      generation: ++scrubSourceGenerationRef.current,
      controller: new AbortController(),
    };
    scrubSourceContextRef.current = context;
    return context;
  }, []);

  const seekVideoForScrub = useCallback(
    async (video: HTMLVideoElement, sourceTime: number, signal: AbortSignal) => {
      while (true) {
        throwIfAborted(signal);

        if (!video.seeking && Math.abs(video.currentTime - sourceTime) < sourceTimeTolerance) {
          return;
        }

        const seekCompleted = waitForVideoEvent(video, 'seeked', signal);

        if (Math.abs(video.currentTime - sourceTime) >= sourceTimeTolerance) {
          video.currentTime = sourceTime;
        }

        await seekCompleted;
        throwIfAborted(signal);
      }
    },
    [],
  );

  const seekTimelineScrubTarget = useCallback(
    async (target: TimelineScrubTarget) => {
      if (!scrubOwnedRef.current) {
        return;
      }

      const context = getScrubSourceContext(target);
      const playerIndex = ([0, 1] as const).find((index) => {
        const slot = playerSlotsRef.current[index];
        return slot.mediaId === target.mediaId && slot.objectUrl === target.objectUrl;
      });
      const resolvedPlayerIndex = playerIndex ?? getOtherPlayerIndex(activePlayerIndexRef.current);
      let video = getPlayer(resolvedPlayerIndex);

      if (!video) {
        return;
      }

      if (
        playerIndex === undefined ||
        video.readyState < HTMLMediaElement.HAVE_METADATA ||
        video.error
      ) {
        const prepared = await preparePlayer(
          resolvedPlayerIndex,
          target.mediaId,
          target.objectUrl,
          null,
          context.controller.signal,
        );
        video = prepared.video;
      }

      const latestTarget = latestScrubTargetRef.current;

      if (
        context.controller.signal.aborted ||
        scrubSourceContextRef.current !== context ||
        context.generation !== scrubSourceGenerationRef.current ||
        !scrubOwnedRef.current ||
        !latestTarget ||
        !areScrubTargetSourcesEqual(latestTarget, target)
      ) {
        return;
      }

      try {
        await runWithStallWatchdog(
          video,
          context.controller.signal,
          videoStallTimeoutMs,
          (stageSignal) => seekVideoForScrub(video, latestTarget.sourceTime, stageSignal),
        );
      } catch (error) {
        if (!(error instanceof VideoStallError)) {
          throw error;
        }

        // Request tua bị treo: nạp lại nguồn rồi tua tới vị trí mới nhất người dùng đang kéo tới.
        video.load();
        await preparePlayer(
          resolvedPlayerIndex,
          target.mediaId,
          target.objectUrl,
          latestScrubTargetRef.current?.sourceTime ?? latestTarget.sourceTime,
          context.controller.signal,
        );
      }

      const currentLatestTarget = latestScrubTargetRef.current;

      if (
        !context.controller.signal.aborted &&
        scrubSourceContextRef.current === context &&
        context.generation === scrubSourceGenerationRef.current &&
        scrubOwnedRef.current &&
        currentLatestTarget &&
        areScrubTargetsEqual(currentLatestTarget, target)
      ) {
        showPlayer(resolvedPlayerIndex);
      }
    },
    [getPlayer, getScrubSourceContext, preparePlayer, seekVideoForScrub, showPlayer],
  );

  const updateScrubTimelineTime = useCallback((timelineTime: number) => {
    pendingScrubUiTimeRef.current = timelineTime;

    if (scrubUiFrameRef.current !== null) {
      return;
    }

    scrubUiFrameRef.current = requestAnimationFrame(() => {
      scrubUiFrameRef.current = null;
      const latestTimelineTime = pendingScrubUiTimeRef.current;
      pendingScrubUiTimeRef.current = null;

      if (latestTimelineTime !== null && scrubOwnedRef.current) {
        optionsRef.current.onTimelineTimeChange(latestTimelineTime);
      }
    });
  }, []);

  const flushScrubTimelineTime = useCallback((timelineTime?: number) => {
    if (scrubUiFrameRef.current !== null) {
      cancelAnimationFrame(scrubUiFrameRef.current);
      scrubUiFrameRef.current = null;
    }

    const latestTimelineTime = timelineTime ?? pendingScrubUiTimeRef.current;
    pendingScrubUiTimeRef.current = null;

    if (latestTimelineTime !== null && latestTimelineTime !== undefined) {
      optionsRef.current.onTimelineTimeChange(latestTimelineTime);
    }
  }, []);

  const resetTimelineScrub = useCallback((releaseOwnership: boolean) => {
    if (releaseOwnership) {
      scrubOwnedRef.current = false;
    }

    scrubSessionActiveRef.current = false;
    scrubSchedulerRef.current?.reset();
    latestScrubTargetRef.current = null;
    scrubSourceContextRef.current?.controller.abort();
    scrubSourceContextRef.current = null;
    scrubSourceGenerationRef.current += 1;

    if (scrubUiFrameRef.current !== null) {
      cancelAnimationFrame(scrubUiFrameRef.current);
      scrubUiFrameRef.current = null;
    }

    pendingScrubUiTimeRef.current = null;
  }, []);

  const requestTimelineScrub = useCallback(
    (timelineTime: number) => {
      if (!scrubOwnedRef.current || !scrubSessionActiveRef.current) {
        return;
      }

      const target = deriveTimelineScrubTarget(timelineTime);

      // Kéo qua ảnh hoặc khoảng trống: không có video để tua, chỉ dời playhead.
      if (!target) {
        latestScrubTargetRef.current = null;
        updateScrubTimelineTime(
          clampTimelineTime(timelineTime, getTimelineDuration(optionsRef.current.clips)),
        );
        return;
      }

      latestScrubTargetRef.current = target;
      const sourceContext = scrubSourceContextRef.current;

      if (
        sourceContext &&
        (sourceContext.mediaId !== target.mediaId || sourceContext.objectUrl !== target.objectUrl)
      ) {
        sourceContext.controller.abort();
        scrubSourceContextRef.current = null;
        scrubSourceGenerationRef.current += 1;
        scrubSchedulerRef.current?.reset();
      }

      scrubSchedulerRef.current ??= createScrubSeekScheduler(
        seekTimelineScrubTarget,
        areScrubTargetsEqual,
        (failedTarget, error) => {
          if (
            scrubOwnedRef.current &&
            latestScrubTargetRef.current &&
            areScrubTargetsEqual(latestScrubTargetRef.current, failedTarget) &&
            !isAbortError(error)
          ) {
            optionsRef.current.onPlaybackError('Không thể tải video xem trước.');
          }
        },
      );
      scrubSchedulerRef.current.request(target);
      updateScrubTimelineTime(target.timelineTime);
    },
    [deriveTimelineScrubTarget, seekTimelineScrubTarget, updateScrubTimelineTime],
  );

  const stopPlaybackWithError = useCallback(
    (error: unknown, generation: number) => {
      if (generationRef.current !== generation || !isMountedRef.current) {
        return;
      }

      cancelAnimationFrameLoop();
      pausePlayers();
      playbackContextRef.current = null;
      playbackRequestedRef.current = false;
      invalidateAsyncOperations();
      optionsRef.current.onIsPlayingChange(false);
      optionsRef.current.onPlaybackError(getPlaybackErrorMessage(error));
    },
    [cancelAnimationFrameLoop, invalidateAsyncOperations, pausePlayers],
  );

  const preloadNextClip = useCallback(
    (context: PlaybackContext, signal: AbortSignal) => {
      const nextPosition = getNextTimelinePlaybackPosition(
        optionsRef.current.clips,
        context.clipIndex,
      );

      const media = nextPosition ? findMedia(nextPosition.clip.mediaId) : null;

      if (!nextPosition || isClockSegment(nextPosition.clip) || !media) {
        preloadedClipRef.current = null;
        return;
      }

      const preparation = preparePlayer(
        getOtherPlayerIndex(context.playerIndex),
        media.id,
        media.objectUrl,
        nextPosition.clip.trimStart,
        signal,
      );

      preloadedClipRef.current = {
        clipId: nextPosition.clip.id,
        clipIndex: nextPosition.clipIndex,
        generation: context.generation,
        preparation,
      };

      void preparation.catch(() => undefined);
    },
    [findMedia, preparePlayer],
  );

  const finishTimelinePlayback = useCallback(
    (context: PlaybackContext) => {
      if (generationRef.current !== context.generation) {
        return;
      }

      cancelAnimationFrameLoop();
      const { clips, mediaItems, onIsPlayingChange, onTimelineTimeChange } = optionsRef.current;
      const timelineDuration = getTimelineDuration(clips);
      const mediaDurations = new Map(mediaItems.map((media) => [media.id, media.duration]));
      const finalPosition = getTimelinePlaybackPosition(clips, timelineDuration, mediaDurations);
      const video = getPlayer(context.playerIndex);

      video?.pause();

      if (video && !context.clock && finalPosition?.clip.id === context.clipId) {
        video.currentTime = finalPosition.sourceTime;
      }

      playbackContextRef.current = null;
      playbackRequestedRef.current = false;
      invalidateAsyncOperations();
      onTimelineTimeChange(timelineDuration);
      onIsPlayingChange(false);
    },
    [cancelAnimationFrameLoop, getPlayer, invalidateAsyncOperations],
  );

  const schedulePlaybackFrameRef = useRef<() => void>(() => undefined);
  const transitionToNextClipRef = useRef<(context: PlaybackContext) => void>(() => undefined);

  const transitionToNextClip = useCallback(
    (context: PlaybackContext) => {
      const controller = asyncControllerRef.current;

      if (
        !controller ||
        controller.signal.aborted ||
        generationRef.current !== context.generation ||
        playbackContextRef.current !== context
      ) {
        return;
      }

      getPlayer(context.playerIndex)?.pause();
      const nextPosition = getNextTimelinePlaybackPosition(
        optionsRef.current.clips,
        context.clipIndex,
      );

      if (!nextPosition) {
        finishTimelinePlayback(context);
        return;
      }

      optionsRef.current.onTimelineTimeChange(nextPosition.clipStart);

      if (isClockSegment(nextPosition.clip)) {
        const clockContext: PlaybackContext = {
          clipId: nextPosition.clip.id,
          clipIndex: nextPosition.clipIndex,
          generation: context.generation,
          playerIndex: context.playerIndex,
          clock: { startedAt: performance.now(), startTimelineTime: nextPosition.clipStart },
        };

        preloadedClipRef.current = null;
        playbackContextRef.current = clockContext;
        preloadNextClip(clockContext, controller.signal);
        schedulePlaybackFrameRef.current();
        return;
      }

      const preloadedClip = preloadedClipRef.current;
      const preparation =
        preloadedClip?.generation === context.generation &&
        preloadedClip.clipId === nextPosition.clip.id &&
        preloadedClip.clipIndex === nextPosition.clipIndex
          ? preloadedClip.preparation
          : (() => {
              const media = findMedia(nextPosition.clip.mediaId);

              if (!media) {
                return Promise.reject(new Error('Không tìm thấy video của clip tiếp theo.'));
              }

              return preparePlayer(
                getOtherPlayerIndex(context.playerIndex),
                media.id,
                media.objectUrl,
                nextPosition.clip.trimStart,
                controller.signal,
              );
            })();

      void (async () => {
        try {
          const prepared = await preparation;

          if (
            controller.signal.aborted ||
            generationRef.current !== context.generation ||
            playbackContextRef.current !== context
          ) {
            return;
          }

          const nextContext: PlaybackContext = {
            clipId: nextPosition.clip.id,
            clipIndex: nextPosition.clipIndex,
            generation: context.generation,
            playerIndex: prepared.playerIndex,
            clock: null,
          };

          preloadedClipRef.current = null;
          playbackContextRef.current = nextContext;
          showPlayer(prepared.playerIndex);
          applySegmentPlayback(prepared.video, nextPosition.clip);
          await prepared.video.play();

          if (
            controller.signal.aborted ||
            generationRef.current !== context.generation ||
            playbackContextRef.current !== nextContext
          ) {
            prepared.video.pause();
            return;
          }

          preloadNextClip(nextContext, controller.signal);
          schedulePlaybackFrameRef.current();
        } catch (error) {
          if (!controller.signal.aborted && generationRef.current === context.generation) {
            stopPlaybackWithError(error, context.generation);
          }
        }
      })();
    },
    [
      findMedia,
      finishTimelinePlayback,
      getPlayer,
      preloadNextClip,
      preparePlayer,
      showPlayer,
      stopPlaybackWithError,
    ],
  );

  const schedulePlaybackFrame = useCallback(() => {
    cancelAnimationFrameLoop();

    animationFrameRef.current = requestAnimationFrame(() => {
      animationFrameRef.current = null;
      const context = playbackContextRef.current;

      if (!context || generationRef.current !== context.generation) {
        return;
      }

      const { clips } = optionsRef.current;
      const clip = clips[context.clipIndex];
      const video = getPlayer(context.playerIndex);

      if (!clip || clip.id !== context.clipId || (!context.clock && !video)) {
        stopPlaybackWithError(new Error('Dòng thời gian đã thay đổi.'), context.generation);
        return;
      }

      if (context.clock) {
        const clipEnd =
          getTimelineClipStart(clips, context.clipIndex) + getTimelineClipDuration(clip);
        const timelineTime = getClockTimelineTime(context.clock);

        if (timelineTime >= clipEnd - clockSegmentEndEpsilon) {
          transitionToNextClipRef.current(context);
          return;
        }

        optionsRef.current.onTimelineTimeChange(timelineTime);
        schedulePlaybackFrameRef.current();
        return;
      }

      if (!video) {
        return;
      }

      // Bật/tắt tiếng track, âm lượng và fade trong lúc phát áp dụng ngay, không cần dừng.
      applySegmentPlayback(video, clip);

      // Proxy có thể ngắn hơn file gốc vài mili giây; phát hết proxy cũng coi như tới cuối clip.
      if (hasReachedTimelineClipEnd(clip, video.currentTime) || video.ended) {
        transitionToNextClipRef.current(context);
        return;
      }

      if (video.error) {
        stopPlaybackWithError(video.error, context.generation);
        return;
      }

      if (video.paused) {
        optionsRef.current.onTimelineTimeChange(
          getTimelineTimeFromPlaybackSource(
            optionsRef.current.clips,
            context.clipIndex,
            video.currentTime,
          ),
        );
        playbackContextRef.current = null;
        playbackRequestedRef.current = false;
        invalidateAsyncOperations();
        optionsRef.current.onIsPlayingChange(false);
        return;
      }

      optionsRef.current.onTimelineTimeChange(
        getTimelineTimeFromPlaybackSource(
          optionsRef.current.clips,
          context.clipIndex,
          video.currentTime,
        ),
      );
      schedulePlaybackFrameRef.current();
    });
  }, [cancelAnimationFrameLoop, getPlayer, invalidateAsyncOperations, stopPlaybackWithError]);

  useEffect(() => {
    transitionToNextClipRef.current = transitionToNextClip;
    schedulePlaybackFrameRef.current = schedulePlaybackFrame;
  }, [schedulePlaybackFrame, transitionToNextClip]);

  const pauseTimelinePlayback = useCallback(() => {
    let pausedTimelineTime = optionsRef.current.currentTimelineTime;

    if (scrubOwnedRef.current && latestScrubTargetRef.current) {
      pausedTimelineTime = latestScrubTargetRef.current.timelineTime;
      flushScrubTimelineTime(pausedTimelineTime);
    }

    resetTimelineScrub(true);
    const context = playbackContextRef.current;

    if (context?.clock && generationRef.current === context.generation) {
      pausedTimelineTime = clampTimelineTime(
        getClockTimelineTime(context.clock),
        getTimelineDuration(optionsRef.current.clips),
      );
      optionsRef.current.onTimelineTimeChange(pausedTimelineTime);
    } else if (context && generationRef.current === context.generation) {
      const video = getPlayer(context.playerIndex);

      if (video) {
        pausedTimelineTime = getTimelineTimeFromPlaybackSource(
          optionsRef.current.clips,
          context.clipIndex,
          video.currentTime,
        );
        optionsRef.current.onTimelineTimeChange(pausedTimelineTime);
      }
    }

    cancelAnimationFrameLoop();
    pausePlayers();
    playbackContextRef.current = null;
    playbackRequestedRef.current = false;
    invalidateAsyncOperations();
    optionsRef.current.onIsPlayingChange(false);
    return pausedTimelineTime;
  }, [
    cancelAnimationFrameLoop,
    flushScrubTimelineTime,
    getPlayer,
    invalidateAsyncOperations,
    pausePlayers,
    resetTimelineScrub,
  ]);

  const beginTimelineScrub = useCallback(() => {
    const timelineTime = pauseTimelinePlayback();
    scrubOwnedRef.current = true;
    scrubSessionActiveRef.current = true;
    scrubSchedulerRef.current?.reset();
    requestTimelineScrub(timelineTime);
  }, [pauseTimelinePlayback, requestTimelineScrub]);

  const endTimelineScrub = useCallback(
    (timelineTime: number) => {
      requestTimelineScrub(timelineTime);
      const target = latestScrubTargetRef.current;
      flushScrubTimelineTime(target?.timelineTime ?? timelineTime);
      scrubSessionActiveRef.current = false;
    },
    [flushScrubTimelineTime, requestTimelineScrub],
  );

  const cancelTimelineScrub = useCallback(() => {
    flushScrubTimelineTime(latestScrubTargetRef.current?.timelineTime);
    scrubSessionActiveRef.current = false;
  }, [flushScrubTimelineTime]);

  const playTimeline = useCallback(async () => {
    const scrubTime = scrubOwnedRef.current ? latestScrubTargetRef.current?.timelineTime : null;
    if (scrubTime !== null && scrubTime !== undefined) {
      flushScrubTimelineTime(scrubTime);
    }

    resetTimelineScrub(true);
    const { clips, currentTimelineTime, mediaItems } = optionsRef.current;
    const timelineDuration = getTimelineDuration(clips);

    playbackRequestedRef.current = true;

    if (timelineDuration <= 0) {
      playbackRequestedRef.current = false;
      optionsRef.current.onTimelineTimeChange(0);
      optionsRef.current.onIsPlayingChange(false);
      return;
    }

    const requestedStartTime = scrubTime ?? currentTimelineTime;
    const startTime = requestedStartTime >= timelineDuration ? 0 : requestedStartTime;
    const mediaDurations = new Map(mediaItems.map((media) => [media.id, media.duration]));
    const position = getTimelinePlaybackPosition(clips, startTime, mediaDurations);

    if (!position) {
      playbackRequestedRef.current = false;
      optionsRef.current.onTimelineTimeChange(0);
      optionsRef.current.onIsPlayingChange(false);
      return;
    }

    cancelAnimationFrameLoop();
    pausePlayers();
    playbackContextRef.current = null;
    const generation = invalidateAsyncOperations();
    const controller = new AbortController();
    asyncControllerRef.current = controller;
    optionsRef.current.onPlaybackError(null);
    optionsRef.current.onTimelineTimeChange(position.timelineTime);
    optionsRef.current.onIsPlayingChange(true);

    if (isClockSegment(position.clip)) {
      const clockContext: PlaybackContext = {
        clipId: position.clip.id,
        clipIndex: position.clipIndex,
        generation,
        playerIndex: activePlayerIndexRef.current,
        clock: { startedAt: performance.now(), startTimelineTime: position.timelineTime },
      };

      playbackContextRef.current = clockContext;
      playbackRequestedRef.current = false;
      preloadNextClip(clockContext, controller.signal);
      schedulePlaybackFrameRef.current();
      return;
    }

    const media = findMedia(position.clip.mediaId);

    if (!media) {
      stopPlaybackWithError(new Error('Không tìm thấy video của clip.'), generation);
      return;
    }

    try {
      const prepared = await preparePlayer(
        choosePlayerForMedia(media.id, media.objectUrl),
        media.id,
        media.objectUrl,
        position.sourceTime,
        controller.signal,
      );

      if (controller.signal.aborted || generationRef.current !== generation) {
        return;
      }

      const context: PlaybackContext = {
        clipId: position.clip.id,
        clipIndex: position.clipIndex,
        generation,
        playerIndex: prepared.playerIndex,
        clock: null,
      };

      playbackContextRef.current = context;
      showPlayer(prepared.playerIndex);
      applySegmentPlayback(prepared.video, position.clip);
      await prepared.video.play();

      if (
        controller.signal.aborted ||
        generationRef.current !== generation ||
        playbackContextRef.current !== context
      ) {
        prepared.video.pause();
        return;
      }

      playbackRequestedRef.current = false;
      preloadNextClip(context, controller.signal);
      schedulePlaybackFrameRef.current();
    } catch (error) {
      if (!controller.signal.aborted && generationRef.current === generation) {
        stopPlaybackWithError(error, generation);
      }
    }
  }, [
    cancelAnimationFrameLoop,
    choosePlayerForMedia,
    findMedia,
    flushScrubTimelineTime,
    invalidateAsyncOperations,
    pausePlayers,
    preparePlayer,
    preloadNextClip,
    resetTimelineScrub,
    showPlayer,
    stopPlaybackWithError,
  ]);

  const isPlaying = options.isPlaying;
  const clips = options.clips;
  const mediaItems = options.mediaItems;
  const target = options.target;

  const previousClipsRef = useRef(clips);

  useEffect(() => {
    const availableMediaIds = new Set(mediaItems.map((media) => media.id));

    for (const playerIndex of [0, 1] as const) {
      const slot = playerSlotsRef.current[playerIndex];

      if (slot.mediaId === null || availableMediaIds.has(slot.mediaId)) {
        continue;
      }

      const video = getPlayer(playerIndex);

      if (video) {
        releaseVideo(video);
      }

      slot.mediaId = null;
      slot.objectUrl = null;
    }
  }, [getPlayer, mediaItems]);

  useEffect(() => {
    const timelineChanged = !areTimelineSegmentsEquivalent(previousClipsRef.current, clips);
    previousClipsRef.current = clips;

    if (timelineChanged && isPlaying) {
      pauseTimelinePlayback();
    }
  }, [clips, isPlaying, pauseTimelinePlayback]);

  useEffect(() => {
    if (isPlaying || playbackRequestedRef.current || scrubOwnedRef.current) {
      return;
    }

    const generation = invalidateAsyncOperations();
    const controller = new AbortController();
    asyncControllerRef.current = controller;
    cancelAnimationFrameLoop();
    pausePlayers();
    playbackContextRef.current = null;

    if (!target) {
      for (const playerIndex of [0, 1] as const) {
        const video = getPlayer(playerIndex);

        if (video) {
          releaseVideo(video);
        }

        playerSlotsRef.current[playerIndex] = { mediaId: null, objectUrl: null };
      }

      return () => controller.abort();
    }

    void (async () => {
      try {
        const prepared = await preparePlayer(
          choosePlayerForMedia(target.mediaId, target.objectUrl),
          target.mediaId,
          target.objectUrl,
          target.mode === 'timeline' ? target.sourceTime : null,
          controller.signal,
        );

        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }

        // Lúc phát timeline có thể đã tắt tiếng, giảm âm lượng hoặc đổi tốc độ; xem trong thư viện luôn như gốc.
        prepared.video.muted = false;
        prepared.video.volume = 1;
        prepared.video.playbackRate = 1;
        showPlayer(prepared.playerIndex);
      } catch {
        if (!controller.signal.aborted && generationRef.current === generation) {
          optionsRef.current.onPlaybackError('Không thể tải video xem trước.');
        }
      }
    })();

    return () => controller.abort();
  }, [
    cancelAnimationFrameLoop,
    choosePlayerForMedia,
    getPlayer,
    invalidateAsyncOperations,
    isPlaying,
    pausePlayers,
    preparePlayer,
    showPlayer,
    target,
  ]);

  useEffect(() => {
    isMountedRef.current = true;
    const playerSlots = playerSlotsRef.current;

    return () => {
      isMountedRef.current = false;
      playbackRequestedRef.current = false;
      resetTimelineScrub(true);
      cancelAnimationFrameLoop();
      invalidateAsyncOperations();
      playbackContextRef.current = null;
      pausePlayers();

      for (const playerIndex of [0, 1] as const) {
        const video = getPlayer(playerIndex);

        if (video) {
          releaseVideo(video);
        }

        playerSlots[playerIndex] = { mediaId: null, objectUrl: null };
      }
    };
  }, [
    cancelAnimationFrameLoop,
    getPlayer,
    invalidateAsyncOperations,
    pausePlayers,
    resetTimelineScrub,
  ]);

  return {
    activePlayerIndex,
    beginTimelineScrub,
    cancelTimelineScrub,
    endTimelineScrub,
    playTimeline,
    pauseTimelinePlayback,
    requestTimelineScrub,
  };
}
