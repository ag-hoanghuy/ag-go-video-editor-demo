import { getTimelineClipDuration, snapTimelineTime } from './timeline';
import {
  canPlaceTimelineClip,
  type TimelineDropTarget,
  type TimelineTrack,
} from './timeline-tracks';

export interface TimelineLaneBounds {
  trackId: string;
  top: number;
  bottom: number;
}

export interface TimelineDragSubject {
  // null khi kéo media mới từ thư viện.
  clipId: string | null;
  duration: number;
  // Khoảng cách (giây) từ mép trái clip tới chỗ chuột nắm, để clip không nhảy khi bắt đầu kéo.
  grabOffset: number;
}

export type TimelineDropPreview =
  | { kind: 'main'; index: number; time: number }
  | { kind: 'track'; trackId: string; start: number; duration: number; createsTrack: boolean }
  | { kind: 'new-track'; start: number; duration: number };

export interface ResolveTimelineDropOptions {
  tracks: readonly TimelineTrack[];
  lanes: readonly TimelineLaneBounds[];
  newTrackZoneBottom: number;
  pointerTime: number;
  pointerY: number;
  subject: TimelineDragSubject;
  snapTargets: readonly number[];
  snapThresholdSeconds: number;
}

// Hút cả mép trái lẫn mép phải của clip, chọn mép nào gần mốc hơn.
export function snapTimelineClipStart(
  start: number,
  duration: number,
  targets: readonly number[],
  thresholdSeconds: number,
): number {
  const startShift = snapTimelineTime(start, targets, thresholdSeconds) - start;
  const endShift =
    snapTimelineTime(start + duration, targets, thresholdSeconds) - (start + duration);

  if (startShift === 0 || endShift === 0) {
    return start + startShift + endShift;
  }

  return start + (Math.abs(startShift) <= Math.abs(endShift) ? startShift : endShift);
}

function findLane(
  lanes: readonly TimelineLaneBounds[],
  pointerY: number,
): TimelineLaneBounds | null {
  const hit = lanes.find((lane) => pointerY >= lane.top && pointerY <= lane.bottom);

  if (hit) {
    return hit;
  }

  let nearest: TimelineLaneBounds | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const lane of lanes) {
    const distance = Math.min(Math.abs(pointerY - lane.top), Math.abs(pointerY - lane.bottom));

    if (distance < nearestDistance) {
      nearest = lane;
      nearestDistance = distance;
    }
  }

  return nearest;
}

export function resolveTimelineDrop(
  options: ResolveTimelineDropOptions,
): TimelineDropPreview | null {
  const { tracks, subject } = options;
  const start = snapTimelineClipStart(
    Math.max(0, options.pointerTime - subject.grabOffset),
    subject.duration,
    options.snapTargets,
    options.snapThresholdSeconds,
  );

  if (options.pointerY <= options.newTrackZoneBottom) {
    return { kind: 'new-track', start: Math.max(0, start), duration: subject.duration };
  }

  const lane = findLane(options.lanes, options.pointerY);
  const trackIndex = lane ? tracks.findIndex((track) => track.id === lane.trackId) : -1;
  const track = tracks[trackIndex];

  if (!track) {
    return null;
  }

  if (trackIndex === 0) {
    // Track chính chèn theo thứ tự: tính trên các clip còn lại sau khi nhấc clip đang kéo ra.
    let index = 0;
    let time = 0;

    for (const clip of track.clips.filter((item) => item.id !== subject.clipId)) {
      const duration = getTimelineClipDuration(clip);

      if (time + duration / 2 > options.pointerTime) {
        break;
      }

      index += 1;
      time += duration;
    }

    return { kind: 'main', index, time };
  }

  const placedStart = Math.max(0, start);

  return {
    kind: 'track',
    trackId: track.id,
    start: placedStart,
    duration: subject.duration,
    createsTrack: !canPlaceTimelineClip(
      track,
      placedStart,
      subject.duration,
      subject.clipId ?? undefined,
    ),
  };
}

export function toTimelineDropTarget(preview: TimelineDropPreview): TimelineDropTarget {
  if (preview.kind === 'main') {
    return { kind: 'main', index: preview.index };
  }

  return preview.kind === 'track'
    ? { kind: 'track', trackId: preview.trackId, start: preview.start }
    : { kind: 'new-track', start: preview.start };
}
