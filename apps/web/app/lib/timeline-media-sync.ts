export interface SyncedMediaElement {
  currentTime: number;
  paused: boolean;
  muted: boolean;
  volume: number;
  playbackRate: number;
  play: () => Promise<void>;
  pause: () => void;
}

export interface TimelineSyncSpan {
  id: string;
  start: number;
  end: number;
  sourceStart: number;
  // Tốc độ phát của clip; trình duyệt giữ cao độ giọng khi đổi playbackRate.
  speed: number;
  muted: boolean;
  // Mức tiếng 0..1 (âm lượng nhân fade) tại thời điểm đang phát.
  volume: number;
}

export interface TimelineMediaSyncState {
  spans: readonly TimelineSyncSpan[];
  time: number;
  isPlaying: boolean;
  now: number;
}

const spanEpsilon = 0.000001;
// Lúc bắt đầu phát hoặc khi đang dừng thì tua chính xác tới đúng khung hình.
const startToleranceSeconds = 0.04;
// Đang phát thì cho lệch nhẹ (tính trên timeline) mới tua lại, tránh giật hình vì tua liên tục.
const driftToleranceSeconds = 0.12;
// Video chính đang chờ dữ liệu (timeline đứng yên) quá lâu thì dừng lớp phủ để không chạy lệch.
const timelineStallPauseMs = 200;

// Đồng bộ thẻ video lớp phủ và thẻ nhạc theo đồng hồ timeline do bộ phát chính điều khiển.
export class TimelineMediaSync {
  private lastTime: number | null = null;
  private lastAdvanceAt = 0;

  constructor(private readonly getElement: (spanId: string) => SyncedMediaElement | null) {}

  update(state: TimelineMediaSyncState): void {
    const { spans, time, isPlaying, now } = state;

    if (this.lastTime === null || Math.abs(time - this.lastTime) > spanEpsilon) {
      this.lastTime = time;
      this.lastAdvanceAt = now;
    }

    const isTimelineStalled = now - this.lastAdvanceAt > timelineStallPauseMs;

    for (const span of spans) {
      const element = this.getElement(span.id);

      if (!element) {
        continue;
      }

      element.muted = span.muted;
      element.volume = Math.min(Math.max(span.volume, 0), 1);

      if (element.playbackRate !== span.speed) {
        element.playbackRate = span.speed;
      }

      const isCovering = time >= span.start - spanEpsilon && time < span.end;
      const expectedTime = isCovering
        ? span.sourceStart + (time - span.start) * span.speed
        : span.sourceStart;

      if (isPlaying && isCovering && !isTimelineStalled) {
        const tolerance = element.paused ? startToleranceSeconds : driftToleranceSeconds;

        // Lệch đo trên nguồn nên quy về timeline trước khi so.
        if (Math.abs(element.currentTime - expectedTime) / span.speed > tolerance) {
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

      if (Math.abs(element.currentTime - expectedTime) > startToleranceSeconds) {
        element.currentTime = expectedTime;
      }
    }
  }
}
