import {
  getTimelineClipEnd,
  type TimelinePlaybackSegment,
  type TimelineTrack,
} from './timeline-tracks';

// Khoảng thời gian một clip video phải phát tiếng nhưng đang bị lớp trên che hình.
export interface TimelineAudioSpan {
  id: string;
  clipId: string;
  mediaId: string;
  start: number;
  end: number;
  sourceStart: number;
}

export interface TimelineAudioElement {
  src: string;
  currentTime: number;
  paused: boolean;
  preload: string;
  play: () => Promise<void>;
  pause: () => void;
  load: () => void;
  removeAttribute: (name: string) => void;
}

export interface TimelineAudioMixerState {
  spans: readonly TimelineAudioSpan[];
  mediaUrls: ReadonlyMap<string, string>;
  time: number;
  isPlaying: boolean;
  now: number;
}

const spanEpsilon = 0.000001;
// Nạp trước tiếng của clip sắp bị che để không bị hụt tiếng lúc chuyển lớp.
const preloadLookaheadSeconds = 1.5;
// Tiếng nền không cần khớp khẩu hình (hình đang bị che) nên cho lệch tới mức này mới tua lại.
const audioDriftToleranceSeconds = 0.25;
// Lúc bắt đầu phát thì tua chính xác; ngưỡng rộng ở trên chỉ để tránh tua lại liên tục khi đang phát.
const audioStartToleranceSeconds = 0.04;
// Hình đang chờ dữ liệu (timeline đứng yên) quá lâu thì dừng tiếng nền để không chạy lệch.
const timelineStallPauseMs = 200;

export function getBackgroundAudioSpans(
  tracks: readonly TimelineTrack[],
  segments: readonly TimelinePlaybackSegment[],
): TimelineAudioSpan[] {
  const spans: TimelineAudioSpan[] = [];

  for (const track of tracks) {
    if (track.muted) {
      continue;
    }

    for (const clip of track.clips) {
      if (clip.kind !== 'video') {
        continue;
      }

      const clipEnd = getTimelineClipEnd(clip);
      let hidden: { start: number; end: number } | null = null;
      const flush = () => {
        if (hidden) {
          spans.push({
            id: `${clip.id}@${hidden.start}`,
            clipId: clip.id,
            mediaId: clip.mediaId,
            start: hidden.start,
            end: hidden.end,
            sourceStart: clip.trimStart + (hidden.start - clip.start),
          });
          hidden = null;
        }
      };

      for (const segment of segments) {
        const segmentEnd = segment.start + (segment.trimEnd - segment.trimStart);
        const overlapStart = Math.max(segment.start, clip.start);
        const overlapEnd = Math.min(segmentEnd, clipEnd);

        if (overlapEnd - overlapStart <= spanEpsilon) {
          continue;
        }

        if (segment.clipId === clip.id) {
          flush();
        } else if (hidden && Math.abs(hidden.end - overlapStart) <= spanEpsilon) {
          hidden.end = overlapEnd;
        } else {
          flush();
          hidden = { start: overlapStart, end: overlapEnd };
        }
      }

      flush();
    }
  }

  return spans.sort((left, right) => left.start - right.start);
}

interface MixerEntry {
  element: TimelineAudioElement;
  url: string;
}

export class TimelineAudioMixer {
  private readonly entries = new Map<string, MixerEntry>();
  private lastTime: number | null = null;
  private lastAdvanceAt = 0;

  constructor(private readonly createElement: () => TimelineAudioElement) {}

  update(state: TimelineAudioMixerState): void {
    const { spans, mediaUrls, time, isPlaying, now } = state;

    if (this.lastTime === null || Math.abs(time - this.lastTime) > spanEpsilon) {
      this.lastTime = time;
      this.lastAdvanceAt = now;
    }

    const isTimelineStalled = now - this.lastAdvanceAt > timelineStallPauseMs;
    const wantedIds = new Set<string>();

    for (const span of spans) {
      const url = mediaUrls.get(span.mediaId);
      const isCovering = time >= span.start - spanEpsilon && time < span.end;
      const isUpcoming = span.start > time && span.start - time <= preloadLookaheadSeconds;

      if (!url || (!isCovering && !isUpcoming)) {
        continue;
      }

      wantedIds.add(span.id);
      const { element } = this.getEntry(span, url);

      if (isPlaying && isCovering && !isTimelineStalled) {
        const expectedTime = span.sourceStart + (time - span.start);

        const tolerance = element.paused ? audioStartToleranceSeconds : audioDriftToleranceSeconds;

        if (Math.abs(element.currentTime - expectedTime) > tolerance) {
          element.currentTime = expectedTime;
        }

        if (element.paused) {
          void element.play().catch(() => undefined);
        }

        continue;
      }

      if (!element.paused) {
        element.pause();
      }

      // Clip sắp bị che: tua sẵn tới điểm bắt đầu để lúc chuyển lớp chỉ cần phát.
      if (
        isUpcoming &&
        Math.abs(element.currentTime - span.sourceStart) > audioDriftToleranceSeconds
      ) {
        element.currentTime = span.sourceStart;
      }
    }

    for (const [id, entry] of this.entries) {
      if (!wantedIds.has(id)) {
        this.release(id, entry);
      }
    }
  }

  dispose(): void {
    for (const [id, entry] of this.entries) {
      this.release(id, entry);
    }
  }

  private getEntry(span: TimelineAudioSpan, url: string): MixerEntry {
    const current = this.entries.get(span.id);

    // Proxy làm xong giữa chừng thì URL đổi: tạo lại thẻ với nguồn mới.
    if (current && current.url === url) {
      return current;
    }

    if (current) {
      this.release(span.id, current);
    }

    const element = this.createElement();
    element.preload = 'auto';
    element.src = url;
    element.currentTime = span.sourceStart;
    const entry = { element, url };
    this.entries.set(span.id, entry);
    return entry;
  }

  private release(id: string, entry: MixerEntry): void {
    entry.element.pause();
    entry.element.removeAttribute('src');
    entry.element.load();
    this.entries.delete(id);
  }
}
