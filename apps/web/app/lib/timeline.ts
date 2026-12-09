export interface TimelineClip {
  id: string;
  mediaId: string;
  trimStart: number;
  trimEnd: number;
}

export interface TimelinePosition {
  clip: TimelineClip;
  clipIndex: number;
  clipStart: number;
  clipEnd: number;
  localOffset: number;
  sourceTime: number;
}

export type TimelineTrimEdge = 'start' | 'end';
export type TimelineCutSide = 'left' | 'right';

export interface TimelineCutPosition {
  clip: TimelineClip;
  clipStart: number;
  sourceTime: number;
}

export interface TimelineZoomRange {
  minimum: number;
  maximum: number;
}

export const minimumTimelineClipDuration = 0.1;
export const maximumTimelinePixelsPerSecond = 240;
// Khoảng trống cuối nội dung để còn chỗ thả clip mới khi timeline vừa khung.
export const timelineEndPaddingPixels = 120;

const defaultTimelinePixelsPerSecond = 20;
const minimumTimelinePixelsPerSecond = 0.01;
const minimumRulerLabelSpacing = 84;
const rulerIntervals = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];
const sourceTimeEpsilon = 0.001;
const timelineComparisonEpsilon = 0.000000001;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

export function clampTimelineTime(time: number, timelineDuration: number): number {
  if (!Number.isFinite(time) || !Number.isFinite(timelineDuration) || timelineDuration <= 0) {
    return 0;
  }

  return clamp(time, 0, timelineDuration);
}

export function createTimelineClip(mediaId: string, duration: number | null): TimelineClip | null {
  if (duration === null || !Number.isFinite(duration) || duration <= 0) {
    return null;
  }

  return {
    id: crypto.randomUUID(),
    mediaId,
    trimStart: 0,
    trimEnd: duration,
  };
}

export function getTimelineClipDuration(clip: TimelineClip): number {
  return Math.max(0, clip.trimEnd - clip.trimStart);
}

export function getTimelineDuration(clips: TimelineClip[]): number {
  return clips.reduce((duration, clip) => duration + getTimelineClipDuration(clip), 0);
}

export function getTimelineSecondsFromPixelDelta(deltaX: number, pixelsPerSecond: number): number {
  return Number.isFinite(deltaX) && pixelsPerSecond > 0 ? deltaX / pixelsPerSecond : 0;
}

export function getTimelineFitPixelsPerSecond(duration: number, availableWidth: number): number {
  const usableWidth = availableWidth - timelineEndPaddingPixels;

  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(usableWidth)) {
    return defaultTimelinePixelsPerSecond;
  }

  if (usableWidth <= 0) {
    return minimumTimelinePixelsPerSecond;
  }

  return clamp(
    usableWidth / duration,
    minimumTimelinePixelsPerSecond,
    maximumTimelinePixelsPerSecond,
  );
}

// Cho thu nhỏ quá mức vừa khung một chút như CapCut, nhưng không thu vô hạn.
export function getTimelineZoomRange(fitPixelsPerSecond: number): TimelineZoomRange {
  const minimum = clamp(
    fitPixelsPerSecond / 2,
    minimumTimelinePixelsPerSecond,
    maximumTimelinePixelsPerSecond,
  );

  return { minimum, maximum: maximumTimelinePixelsPerSecond };
}

export function clampTimelinePixelsPerSecond(
  pixelsPerSecond: number,
  range: TimelineZoomRange,
): number {
  return Number.isFinite(pixelsPerSecond)
    ? clamp(pixelsPerSecond, range.minimum, range.maximum)
    : range.minimum;
}

// Kéo mép phải thì các clip phía sau dồn theo, nên chỉ playhead là mốc cố định để hút.
export function getTimelineTrimSnapTargets(
  clips: TimelineClip[],
  clipId: string,
  edge: TimelineTrimEdge,
  playheadTime: number,
): number[] {
  const clipIndex = clips.findIndex((clip) => clip.id === clipId);

  if (clipIndex === -1) {
    return [];
  }

  if (edge === 'end') {
    return [playheadTime];
  }

  const boundaries = getTimelineClipBoundaries(clips).filter(
    (_, index) => index !== clipIndex && index !== clipIndex + 1,
  );

  return [playheadTime, ...boundaries];
}

export function snapTimelineTime(
  time: number,
  targets: readonly number[],
  thresholdSeconds: number,
): number {
  let snappedTime = time;
  let closestDistance = thresholdSeconds;

  for (const target of targets) {
    const distance = Math.abs(target - time);

    if (distance <= closestDistance) {
      snappedTime = target;
      closestDistance = distance;
    }
  }

  return snappedTime;
}

export function trimTimelineClip(
  clip: TimelineClip,
  edge: TimelineTrimEdge,
  requestedSourceTime: number,
  mediaDuration: number,
): TimelineClip {
  if (
    !Number.isFinite(requestedSourceTime) ||
    !Number.isFinite(mediaDuration) ||
    mediaDuration <= 0
  ) {
    return clip;
  }

  if (edge === 'start') {
    const maximumTrimStart = Math.min(
      clip.trimEnd - minimumTimelineClipDuration,
      mediaDuration - minimumTimelineClipDuration,
    );

    if (maximumTrimStart < 0) {
      return clip;
    }

    const trimStart = clamp(requestedSourceTime, 0, maximumTrimStart);
    return trimStart === clip.trimStart ? clip : { ...clip, trimStart };
  }

  const minimumTrimEnd = clip.trimStart + minimumTimelineClipDuration;

  if (minimumTrimEnd > mediaDuration) {
    return clip;
  }

  const trimEnd = clamp(requestedSourceTime, minimumTrimEnd, mediaDuration);
  return trimEnd === clip.trimEnd ? clip : { ...clip, trimEnd };
}

export function canSplitTimelineClip(clip: TimelineClip, sourceTime: number): boolean {
  if (!Number.isFinite(sourceTime)) {
    return false;
  }

  const leftDuration = sourceTime - clip.trimStart;
  const rightDuration = clip.trimEnd - sourceTime;

  return (
    leftDuration + timelineComparisonEpsilon >= minimumTimelineClipDuration &&
    rightDuration + timelineComparisonEpsilon >= minimumTimelineClipDuration
  );
}

// Clip nằm dưới playhead và có thể cắt tại đó; không cần chọn clip trước như CapCut.
export function getTimelineCutPosition(
  clips: TimelineClip[],
  globalTime: number,
): TimelineCutPosition | null {
  const position = getTimelinePositionAtTime(clips, globalTime);

  if (!position) {
    return null;
  }

  const sourceTime = position.clip.trimStart + position.localOffset;

  return canSplitTimelineClip(position.clip, sourceTime)
    ? { clip: position.clip, clipStart: position.clipStart, sourceTime }
    : null;
}

export function removeTimelineClipSide(
  clips: TimelineClip[],
  clipId: string,
  side: TimelineCutSide,
  sourceTime: number,
): TimelineClip[] | null {
  const clipIndex = clips.findIndex((clip) => clip.id === clipId);
  const clip = clips[clipIndex];

  if (!clip || !canSplitTimelineClip(clip, sourceTime)) {
    return null;
  }

  const trimmedClip =
    side === 'left' ? { ...clip, trimStart: sourceTime } : { ...clip, trimEnd: sourceTime };

  return clips.map((item, index) => (index === clipIndex ? trimmedClip : item));
}

export function splitTimelineClip(
  clips: TimelineClip[],
  clipId: string,
  sourceTime: number,
  leftClipId: string,
  rightClipId: string,
): TimelineClip[] | null {
  const clipIndex = clips.findIndex((clip) => clip.id === clipId);
  const clip = clips[clipIndex];
  const idsAreValid =
    leftClipId.length > 0 &&
    rightClipId.length > 0 &&
    leftClipId !== rightClipId &&
    !clips.some((item) => item.id === leftClipId || item.id === rightClipId);

  if (!clip || !idsAreValid || !canSplitTimelineClip(clip, sourceTime)) {
    return null;
  }

  const leftClip: TimelineClip = {
    ...clip,
    id: leftClipId,
    trimEnd: sourceTime,
  };
  const rightClip: TimelineClip = {
    ...clip,
    id: rightClipId,
    trimStart: sourceTime,
  };

  return [...clips.slice(0, clipIndex), leftClip, rightClip, ...clips.slice(clipIndex + 1)];
}

export function deleteTimelineClip(clips: TimelineClip[], clipId: string): TimelineClip[] {
  return clips.filter((clip) => clip.id !== clipId);
}

export function getTimelinePositionAtTime(
  clips: TimelineClip[],
  globalTime: number,
  mediaDurations?: ReadonlyMap<string, number | null>,
): TimelinePosition | null {
  const timelineDuration = getTimelineDuration(clips);

  if (timelineDuration <= 0) {
    return null;
  }

  const safeGlobalTime = clampTimelineTime(globalTime, timelineDuration);
  let clipStart = 0;
  let lastPosition: TimelinePosition | null = null;

  for (let clipIndex = 0; clipIndex < clips.length; clipIndex += 1) {
    const clip = clips[clipIndex];

    if (!clip) {
      continue;
    }

    const clipDuration = getTimelineClipDuration(clip);

    if (clipDuration <= 0) {
      continue;
    }

    const clipEnd = clipStart + clipDuration;
    const localOffset = clamp(safeGlobalTime - clipStart, 0, clipDuration);
    const mediaDuration = mediaDurations?.get(clip.mediaId);
    const sourceLimit =
      mediaDuration !== null &&
      mediaDuration !== undefined &&
      Number.isFinite(mediaDuration) &&
      mediaDuration > 0
        ? Math.min(clip.trimEnd, mediaDuration)
        : clip.trimEnd;
    const sourceRange = Math.max(0, sourceLimit - clip.trimStart);
    const epsilon = Math.min(sourceTimeEpsilon, sourceRange / 2);
    const maximumSourceTime = Math.max(clip.trimStart, sourceLimit - epsilon);
    const sourceTime = clamp(clip.trimStart + localOffset, clip.trimStart, maximumSourceTime);
    const position = {
      clip,
      clipIndex,
      clipStart,
      clipEnd,
      localOffset,
      sourceTime,
    };

    if (safeGlobalTime < clipEnd) {
      return position;
    }

    lastPosition = position;
    clipStart = clipEnd;
  }

  return lastPosition;
}

export function getTimelineTimeFromContentX(
  contentX: number,
  timelineDuration: number,
  pixelsPerSecond: number,
): number {
  if (!Number.isFinite(contentX) || pixelsPerSecond <= 0) {
    return 0;
  }

  return clampTimelineTime(contentX / pixelsPerSecond, timelineDuration);
}

export function getTimelineContentXFromTime(
  time: number,
  timelineDuration: number,
  pixelsPerSecond: number,
): number {
  return clampTimelineTime(time, timelineDuration) * pixelsPerSecond;
}

export function formatTimelineTime(time: number): string {
  const totalCentiseconds = Math.max(0, Math.round((Number.isFinite(time) ? time : 0) * 100));
  const centiseconds = totalCentiseconds % 100;
  const totalSeconds = Math.floor(totalCentiseconds / 100);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  const secondText = `${String(seconds).padStart(2, '0')}.${String(centiseconds).padStart(2, '0')}`;

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${secondText}`;
  }

  return `${String(minutes).padStart(2, '0')}:${secondText}`;
}

export function getTimelineClipStart(clips: TimelineClip[], clipIndex: number): number {
  return clips
    .slice(0, Math.max(0, clipIndex))
    .reduce((start, clip) => start + getTimelineClipDuration(clip), 0);
}

export function getTimelineClipEnd(clips: TimelineClip[], clipIndex: number): number {
  const clip = clips[clipIndex];
  return clip ? getTimelineClipStart(clips, clipIndex) + getTimelineClipDuration(clip) : 0;
}

export function getTimelineClipWidth(clip: TimelineClip, pixelsPerSecond: number): number {
  return getTimelineClipDuration(clip) * pixelsPerSecond;
}

export function getTimelineClipBoundaries(clips: TimelineClip[]): number[] {
  const boundaries = [0];

  for (const clip of clips) {
    boundaries.push((boundaries.at(-1) ?? 0) + getTimelineClipDuration(clip));
  }

  return boundaries;
}

export function insertTimelineClip(
  clips: TimelineClip[],
  clip: TimelineClip,
  insertionIndex: number,
): TimelineClip[] {
  const safeIndex = Math.min(Math.max(0, insertionIndex), clips.length);
  return [...clips.slice(0, safeIndex), clip, ...clips.slice(safeIndex)];
}

export function getTimelineRulerInterval(pixelsPerSecond: number): number {
  return (
    rulerIntervals.find((interval) => interval * pixelsPerSecond >= minimumRulerLabelSpacing) ??
    rulerIntervals.at(-1) ??
    1
  );
}

export function getTimelineRulerMarks(endTime: number, interval: number): number[] {
  if (!Number.isFinite(endTime) || endTime <= 0 || interval <= 0) {
    return [0];
  }

  const markCount = Math.floor(endTime / interval + timelineComparisonEpsilon) + 1;
  return Array.from({ length: markCount }, (_, index) => index * interval);
}

export function formatTimelineRulerLabel(time: number, interval: number): string {
  const totalSeconds = Math.floor(time + timelineComparisonEpsilon);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const minuteLabel = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const label = hours > 0 ? `${String(hours).padStart(2, '0')}:${minuteLabel}` : minuteLabel;

  if (interval >= 1) {
    return label;
  }

  const tenths = Math.round((time - totalSeconds) * 10) % 10;
  return `${label}.${tenths}`;
}
