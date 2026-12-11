import {
  clampTimelineTime,
  getClipOffsetAtSourceTime,
  getTimelineClipDuration,
  getTimelineClipStart,
  getTimelineDuration,
  getTimelinePositionAtTime,
  type TimelinePosition,
  type TimelineSourceRange,
} from './timeline';

export interface TimelinePlaybackClipPosition<T extends TimelineSourceRange = TimelineSourceRange> {
  clip: T;
  clipIndex: number;
  clipStart: number;
  clipEnd: number;
}

export interface TimelinePlaybackPosition<
  T extends TimelineSourceRange = TimelineSourceRange,
> extends TimelinePosition<T> {
  timelineTime: number;
  timelineDuration: number;
  isAtTimelineEnd: boolean;
}

const playbackBoundaryEpsilon = 0.001;

export function getTimelinePlaybackPosition<T extends TimelineSourceRange>(
  clips: readonly T[],
  globalTime: number,
  mediaDurations?: ReadonlyMap<string, number | null>,
): TimelinePlaybackPosition<T> | null {
  const timelineDuration = getTimelineDuration(clips);
  const position = getTimelinePositionAtTime(clips, globalTime, mediaDurations);

  if (!position) {
    return null;
  }

  const timelineTime = clampTimelineTime(globalTime, timelineDuration);

  return {
    ...position,
    timelineTime,
    timelineDuration,
    isAtTimelineEnd: timelineTime >= timelineDuration,
  };
}

export function getNextTimelinePlaybackPosition<T extends TimelineSourceRange>(
  clips: readonly T[],
  clipIndex: number,
): TimelinePlaybackClipPosition<T> | null {
  for (let nextClipIndex = clipIndex + 1; nextClipIndex < clips.length; nextClipIndex += 1) {
    const clip = clips[nextClipIndex];

    if (!clip) {
      continue;
    }

    const clipDuration = getTimelineClipDuration(clip);

    if (clipDuration <= 0) {
      continue;
    }

    const clipStart = getTimelineClipStart(clips, nextClipIndex);

    return {
      clip,
      clipIndex: nextClipIndex,
      clipStart,
      clipEnd: clipStart + clipDuration,
    };
  }

  return null;
}

export function getTimelineTimeFromPlaybackSource(
  clips: readonly TimelineSourceRange[],
  clipIndex: number,
  sourceTime: number,
): number {
  const clip = clips[clipIndex];

  if (!clip) {
    return 0;
  }

  const clipDuration = getTimelineClipDuration(clip);
  const clipStart = getTimelineClipStart(clips, clipIndex);
  const safeSourceTime = Number.isFinite(sourceTime) ? sourceTime : clip.trimStart;
  const localOffset = Math.min(
    Math.max(getClipOffsetAtSourceTime(clip, safeSourceTime), 0),
    clipDuration,
  );

  return clampTimelineTime(clipStart + localOffset, getTimelineDuration(clips));
}

export function hasReachedTimelineClipEnd(clip: TimelineSourceRange, sourceTime: number): boolean {
  return Number.isFinite(sourceTime) && sourceTime + playbackBoundaryEpsilon >= clip.trimEnd;
}
