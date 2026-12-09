import {
  canSplitTimelineClip,
  getTimelineClipDuration,
  timelineComparisonEpsilon,
  trimTimelineClip,
  type TimelineClip,
  type TimelineClipKind,
  type TimelineTrimEdge,
} from './timeline';

export interface TimelineTrack {
  id: string;
  clips: TimelineClip[];
  muted: boolean;
}

export type TimelineDropTarget =
  | { kind: 'main'; index: number }
  | { kind: 'track'; trackId: string; start: number }
  | { kind: 'new-track'; start: number };

export type TimelineCutSide = 'left' | 'right';

export interface TimelineClipLocation {
  track: TimelineTrack;
  trackIndex: number;
  clip: TimelineClip;
  clipIndex: number;
}

export interface TimelineCutTarget {
  clip: TimelineClip;
  trackIndex: number;
  sourceTime: number;
}

export type TimelineSegmentKind = TimelineClipKind | 'gap';

// Đoạn phát sau khi làm phẳng các track: mỗi khoảng thời gian chỉ hiện clip của track cao nhất.
export interface TimelinePlaybackSegment {
  id: string;
  kind: TimelineSegmentKind;
  mediaId: string | null;
  clipId: string | null;
  trackId: string | null;
  start: number;
  trimStart: number;
  trimEnd: number;
  muted: boolean;
}

export const mainTimelineTrackId = 'main';
// CapCut mặc định ảnh dài 5 giây; ảnh không có thời gian nguồn nên kéo dài tối đa 1 giờ.
export const defaultImageClipDuration = 5;
export const maximumImageClipDuration = 3600;

const overlapEpsilon = 0.000001;

export function createTimelineTracks(): TimelineTrack[] {
  return [{ id: mainTimelineTrackId, clips: [], muted: false }];
}

export function createTimelineClip(
  mediaId: string,
  kind: TimelineClipKind,
  duration: number | null,
): TimelineClip | null {
  const clipDuration = kind === 'image' ? defaultImageClipDuration : duration;

  if (clipDuration === null || !Number.isFinite(clipDuration) || clipDuration <= 0) {
    return null;
  }

  return {
    id: crypto.randomUUID(),
    mediaId,
    kind,
    start: 0,
    trimStart: 0,
    trimEnd: clipDuration,
  };
}

export function getTimelineClipEnd(clip: TimelineClip): number {
  return clip.start + getTimelineClipDuration(clip);
}

export function getTimelineTracksDuration(tracks: readonly TimelineTrack[]): number {
  return tracks.reduce(
    (duration, track) =>
      track.clips.reduce(
        (trackEnd, clip) => Math.max(trackEnd, getTimelineClipEnd(clip)),
        duration,
      ),
    0,
  );
}

export function getTimelineClipMediaDuration(
  clip: TimelineClip,
  mediaDuration: number | null,
): number {
  return clip.kind === 'image' ? maximumImageClipDuration : (mediaDuration ?? clip.trimEnd);
}

export function findTimelineClip(
  tracks: readonly TimelineTrack[],
  clipId: string,
): TimelineClipLocation | null {
  for (let trackIndex = 0; trackIndex < tracks.length; trackIndex += 1) {
    const track = tracks[trackIndex];
    const clipIndex = track?.clips.findIndex((clip) => clip.id === clipId) ?? -1;
    const clip = track?.clips[clipIndex];

    if (track && clip) {
      return { track, trackIndex, clip, clipIndex };
    }
  }

  return null;
}

export function getAllTimelineClips(tracks: readonly TimelineTrack[]): TimelineClip[] {
  return tracks.flatMap((track) => track.clips);
}

function packMainTrackClips(clips: readonly TimelineClip[]): TimelineClip[] {
  let start = 0;

  return clips.map((clip) => {
    const packedClip = clip.start === start ? clip : { ...clip, start };
    start += getTimelineClipDuration(clip);
    return packedClip;
  });
}

function sortClipsByStart(clips: readonly TimelineClip[]): TimelineClip[] {
  return [...clips].sort((left, right) => left.start - right.start);
}

// Track chính luôn hút clip; track phủ rỗng thì bỏ đi.
function normalizeTracks(tracks: readonly TimelineTrack[]): TimelineTrack[] {
  return tracks.flatMap((track, trackIndex) => {
    if (trackIndex === 0) {
      return [{ ...track, clips: packMainTrackClips(track.clips) }];
    }

    return track.clips.length > 0 ? [{ ...track, clips: sortClipsByStart(track.clips) }] : [];
  });
}

export function canPlaceTimelineClip(
  track: TimelineTrack,
  start: number,
  duration: number,
  ignoredClipId?: string,
): boolean {
  const end = start + duration;

  return track.clips.every(
    (clip) =>
      clip.id === ignoredClipId ||
      end <= clip.start + overlapEpsilon ||
      start >= getTimelineClipEnd(clip) - overlapEpsilon,
  );
}

function withClip(track: TimelineTrack, clip: TimelineClip): TimelineTrack {
  return { ...track, clips: sortClipsByStart([...track.clips, clip]) };
}

export function addTimelineClip(
  tracks: readonly TimelineTrack[],
  clip: TimelineClip,
  target: TimelineDropTarget,
  newTrackId: string,
): TimelineTrack[] {
  const [mainTrack, ...overlayTracks] = tracks;

  if (!mainTrack) {
    return [...tracks];
  }

  if (target.kind === 'main') {
    const index = Math.min(Math.max(0, target.index), mainTrack.clips.length);
    const clips = [...mainTrack.clips.slice(0, index), clip, ...mainTrack.clips.slice(index)];
    return normalizeTracks([{ ...mainTrack, clips }, ...overlayTracks]);
  }

  const start = Math.max(0, target.start);
  const placedClip = { ...clip, start };
  const newTrack: TimelineTrack = { id: newTrackId, clips: [placedClip], muted: false };

  if (target.kind === 'new-track') {
    return normalizeTracks([...tracks, newTrack]);
  }

  const trackIndex = tracks.findIndex((track) => track.id === target.trackId);
  const track = tracks[trackIndex];

  if (!track || trackIndex === 0) {
    return normalizeTracks([...tracks, newTrack]);
  }

  // Chỗ thả đã có clip thì như CapCut: chèn track mới ngay phía trên track đó.
  if (!canPlaceTimelineClip(track, start, getTimelineClipDuration(clip))) {
    return normalizeTracks([
      ...tracks.slice(0, trackIndex + 1),
      newTrack,
      ...tracks.slice(trackIndex + 1),
    ]);
  }

  return normalizeTracks(
    tracks.map((item, index) => (index === trackIndex ? withClip(item, placedClip) : item)),
  );
}

export function moveTimelineClip(
  tracks: readonly TimelineTrack[],
  clipId: string,
  target: TimelineDropTarget,
  newTrackId: string,
): TimelineTrack[] | null {
  const location = findTimelineClip(tracks, clipId);

  if (!location) {
    return null;
  }

  // Giữ track nguồn (dù rỗng) tới khi chèn xong để target.trackId vẫn tìm được.
  const tracksWithoutClip = tracks.map((track, index) =>
    index === location.trackIndex
      ? { ...track, clips: track.clips.filter((clip) => clip.id !== clipId) }
      : track,
  );
  const packedTracks = tracksWithoutClip.map((track, index) =>
    index === 0 ? { ...track, clips: packMainTrackClips(track.clips) } : track,
  );

  return addTimelineClip(packedTracks, location.clip, target, newTrackId);
}

function replaceTimelineClip(
  tracks: readonly TimelineTrack[],
  location: TimelineClipLocation,
  clips: TimelineClip[],
): TimelineTrack[] {
  return tracks.map((track, index) =>
    index === location.trackIndex
      ? {
          ...track,
          clips: [
            ...track.clips.slice(0, location.clipIndex),
            ...clips,
            ...track.clips.slice(location.clipIndex + 1),
          ],
        }
      : track,
  );
}

// Kéo mép trái trên track chính chưa dồn clip ngay (mép phải đứng yên như CapCut); dồn khi thả chuột.
export function trimTimelineTrackClip(
  tracks: readonly TimelineTrack[],
  clipId: string,
  edge: TimelineTrimEdge,
  requestedSourceTime: number,
  mediaDuration: number,
): TimelineTrack[] {
  const location = findTimelineClip(tracks, clipId);

  if (!location) {
    return [...tracks];
  }

  const { clip, track, trackIndex, clipIndex } = location;
  const isMainTrack = trackIndex === 0;
  let requested = requestedSourceTime;

  if (edge === 'start') {
    const previousClip = isMainTrack ? undefined : track.clips[clipIndex - 1];
    const earliestStart = previousClip ? getTimelineClipEnd(previousClip) : 0;
    requested = Math.max(requested, clip.trimStart - (clip.start - earliestStart));
  } else if (!isMainTrack) {
    const nextClip = track.clips[clipIndex + 1];

    if (nextClip) {
      requested = Math.min(requested, clip.trimStart + (nextClip.start - clip.start));
    }
  }

  const trimmedClip = trimTimelineClip(clip, edge, requested, mediaDuration);

  if (trimmedClip === clip) {
    return [...tracks];
  }

  const movedClip =
    edge === 'start'
      ? { ...trimmedClip, start: clip.start + (trimmedClip.trimStart - clip.trimStart) }
      : trimmedClip;
  const nextTracks = replaceTimelineClip(tracks, location, [movedClip]);

  return isMainTrack && edge === 'end'
    ? nextTracks.map((item, index) =>
        index === 0 ? { ...item, clips: packMainTrackClips(item.clips) } : item,
      )
    : nextTracks;
}

export function finishTimelineTrim(tracks: readonly TimelineTrack[]): TimelineTrack[] {
  return normalizeTracks(tracks);
}

export function splitTimelineTrackClip(
  tracks: readonly TimelineTrack[],
  clipId: string,
  sourceTime: number,
  leftClipId: string,
  rightClipId: string,
): TimelineTrack[] | null {
  const location = findTimelineClip(tracks, clipId);

  if (!location || !canSplitTimelineClip(location.clip, sourceTime)) {
    return null;
  }

  const { clip } = location;
  const leftClip: TimelineClip = { ...clip, id: leftClipId, trimEnd: sourceTime };
  const rightClip: TimelineClip = {
    ...clip,
    id: rightClipId,
    trimStart: sourceTime,
    start: clip.start + (sourceTime - clip.trimStart),
  };

  return normalizeTracks(replaceTimelineClip(tracks, location, [leftClip, rightClip]));
}

export function removeTimelineClipSide(
  tracks: readonly TimelineTrack[],
  clipId: string,
  side: TimelineCutSide,
  sourceTime: number,
): TimelineTrack[] | null {
  const location = findTimelineClip(tracks, clipId);

  if (!location || !canSplitTimelineClip(location.clip, sourceTime)) {
    return null;
  }

  const { clip } = location;
  const trimmedClip: TimelineClip =
    side === 'left'
      ? { ...clip, trimStart: sourceTime, start: clip.start + (sourceTime - clip.trimStart) }
      : { ...clip, trimEnd: sourceTime };

  return normalizeTracks(replaceTimelineClip(tracks, location, [trimmedClip]));
}

export function deleteTimelineTrackClip(
  tracks: readonly TimelineTrack[],
  clipId: string,
): TimelineTrack[] {
  const location = findTimelineClip(tracks, clipId);
  return location ? normalizeTracks(replaceTimelineClip(tracks, location, [])) : [...tracks];
}

export function toggleTimelineTrackMute(
  tracks: readonly TimelineTrack[],
  trackId: string,
): TimelineTrack[] {
  return tracks.map((track) => (track.id === trackId ? { ...track, muted: !track.muted } : track));
}

function isTimeInsideClip(clip: TimelineClip, time: number): boolean {
  return clip.start <= time + timelineComparisonEpsilon && time < getTimelineClipEnd(clip);
}

function findClipAtTime(track: TimelineTrack | undefined, time: number): TimelineClip | null {
  return track?.clips.find((clip) => isTimeInsideClip(clip, time)) ?? null;
}

// Ưu tiên clip đang chọn nếu nằm dưới playhead, sau đó tới track chính rồi track cao nhất (như CapCut).
export function getTimelineCutTarget(
  tracks: readonly TimelineTrack[],
  time: number,
  selectedClipId: string | null,
): TimelineCutTarget | null {
  const selected = selectedClipId ? findTimelineClip(tracks, selectedClipId) : null;
  const searchOrder = [
    0,
    ...tracks
      .map((_, index) => index)
      .slice(1)
      .reverse(),
  ];
  const candidate =
    selected && isTimeInsideClip(selected.clip, time)
      ? { clip: selected.clip, trackIndex: selected.trackIndex }
      : searchOrder
          .map((trackIndex) => ({ clip: findClipAtTime(tracks[trackIndex], time), trackIndex }))
          .find((item): item is { clip: TimelineClip; trackIndex: number } => item.clip !== null);

  if (!candidate) {
    return null;
  }

  const sourceTime = candidate.clip.trimStart + (time - candidate.clip.start);

  return canSplitTimelineClip(candidate.clip, sourceTime)
    ? { clip: candidate.clip, trackIndex: candidate.trackIndex, sourceTime }
    : null;
}

// Kéo mép phải trên track chính thì các clip phía sau dồn theo nên không dùng làm mốc hút.
export function getTimelineTrimSnapTargets(
  tracks: readonly TimelineTrack[],
  clipId: string,
  edge: TimelineTrimEdge,
  playheadTime: number,
): number[] {
  const location = findTimelineClip(tracks, clipId);

  if (!location) {
    return [];
  }

  const movesWithEdge = (clip: TimelineClip, trackIndex: number) =>
    edge === 'end' &&
    trackIndex === 0 &&
    location.trackIndex === 0 &&
    clip.start > location.clip.start;
  const edges = tracks.flatMap((track, trackIndex) =>
    track.clips
      .filter((clip) => clip.id !== clipId && !movesWithEdge(clip, trackIndex))
      .flatMap((clip) => [clip.start, getTimelineClipEnd(clip)]),
  );

  return [playheadTime, 0, ...edges];
}

export function getTimelineMoveSnapTargets(
  tracks: readonly TimelineTrack[],
  ignoredClipId: string | null,
  playheadTime: number,
): number[] {
  const edges = getAllTimelineClips(tracks)
    .filter((clip) => clip.id !== ignoredClipId)
    .flatMap((clip) => [clip.start, getTimelineClipEnd(clip)]);

  return [playheadTime, 0, ...edges];
}

export function flattenTimelineTracks(tracks: readonly TimelineTrack[]): TimelinePlaybackSegment[] {
  const duration = getTimelineTracksDuration(tracks);
  const boundaries = [
    ...new Set([
      0,
      duration,
      ...getAllTimelineClips(tracks).flatMap((clip) => [clip.start, getTimelineClipEnd(clip)]),
    ]),
  ]
    .filter((time) => time >= 0 && time <= duration)
    .sort((left, right) => left - right);
  const segments: TimelinePlaybackSegment[] = [];

  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const start = boundaries[index] ?? 0;
    const end = boundaries[index + 1] ?? start;

    if (end - start <= overlapEpsilon) {
      continue;
    }

    let visibleClip: TimelineClip | null = null;
    let visibleTrack: TimelineTrack | null = null;

    for (let trackIndex = tracks.length - 1; trackIndex >= 0 && !visibleClip; trackIndex -= 1) {
      const track = tracks[trackIndex];
      visibleClip = findClipAtTime(track, start);
      visibleTrack = visibleClip ? (track ?? null) : null;
    }

    const previous = segments.at(-1);

    if (previous && visibleClip && previous.clipId === visibleClip.id) {
      previous.trimEnd += end - start;
      continue;
    }

    if (previous && !visibleClip && previous.kind === 'gap') {
      previous.trimEnd += end - start;
      continue;
    }

    segments.push(
      visibleClip && visibleTrack
        ? {
            id: `${visibleClip.id}@${start}`,
            kind: visibleClip.kind,
            mediaId: visibleClip.mediaId,
            clipId: visibleClip.id,
            trackId: visibleTrack.id,
            start,
            trimStart: visibleClip.trimStart + (start - visibleClip.start),
            trimEnd: visibleClip.trimStart + (end - visibleClip.start),
            muted: visibleTrack.muted,
          }
        : {
            id: `gap@${start}`,
            kind: 'gap',
            mediaId: null,
            clipId: null,
            trackId: null,
            start,
            trimStart: 0,
            trimEnd: end - start,
            muted: true,
          },
    );
  }

  return segments;
}

// Bật/tắt tiếng không làm đổi cấu trúc phát nên không cần dừng phát.
export function areTimelineSegmentsEquivalent(
  left: readonly TimelinePlaybackSegment[],
  right: readonly TimelinePlaybackSegment[],
): boolean {
  return (
    left.length === right.length &&
    left.every((segment, index) => {
      const other = right[index];

      return (
        other !== undefined &&
        segment.id === other.id &&
        segment.mediaId === other.mediaId &&
        segment.trimStart === other.trimStart &&
        segment.trimEnd === other.trimEnd
      );
    })
  );
}
