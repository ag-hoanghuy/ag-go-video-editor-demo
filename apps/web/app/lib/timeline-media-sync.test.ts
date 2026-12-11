import { describe, expect, it } from 'vitest';
import {
  TimelineMediaSync,
  type SyncedMediaElement,
  type TimelineSyncSpan,
} from './timeline-media-sync';

class FakeVideo implements SyncedMediaElement {
  currentTime = 0;
  paused = true;
  muted = false;
  volume = 1;
  playbackRate = 1;

  play = async () => {
    this.paused = false;
  };

  pause = () => {
    this.paused = true;
  };
}

// Video phủ từ giây 5 đến 9 trên timeline, bắt đầu ở giây 8 của file nguồn.
const span: TimelineSyncSpan = {
  id: 'a',
  start: 5,
  end: 9,
  sourceStart: 8,
  speed: 1,
  muted: false,
  volume: 1,
};

function setup() {
  const video = new FakeVideo();
  const sync = new TimelineMediaSync((id) => (id === 'a' ? video : null));
  const update = (time: number, isPlaying: boolean, now: number, spans = [span]) =>
    sync.update({ spans, time, isPlaying, now });

  return { video, update };
}

describe('TimelineMediaSync', () => {
  it('video sắp hiện được tua sẵn tới điểm bắt đầu và chưa phát', () => {
    const { video, update } = setup();

    update(4, true, 0);

    expect(video).toMatchObject({ currentTime: 8, paused: true });
  });

  it('tới lúc hiện thì phát đúng vị trí; lệch quá 0,12 giây mới tua lại', () => {
    const { video, update } = setup();

    update(5.5, true, 0);
    expect(video).toMatchObject({ currentTime: 8.5, paused: false });

    video.currentTime = 9.1;
    update(6, true, 16);
    expect(video.currentTime).toBeCloseTo(9.1);

    video.currentTime = 9.3;
    update(6.1, true, 32);
    expect(video.currentTime).toBeCloseTo(9.1);
  });

  it('đang dừng hoặc kéo playhead thì dừng video và tua theo đúng khung hình', () => {
    const { video, update } = setup();

    update(5.5, true, 0);
    update(7.25, false, 16);

    expect(video).toMatchObject({ paused: true });
    expect(video.currentTime).toBeCloseTo(10.25);
  });

  it('video chính chờ dữ liệu (timeline đứng yên quá 200 ms) thì dừng lớp phủ, chạy lại thì phát tiếp', () => {
    const { video, update } = setup();

    update(6, true, 0);
    update(6, true, 250);
    expect(video.paused).toBe(true);

    update(6.05, true, 300);
    expect(video.paused).toBe(false);
  });

  it('tắt tiếng track thì video phủ bị tắt tiếng ngay', () => {
    const { video, update } = setup();

    update(6, true, 0, [{ ...span, muted: true }]);

    expect(video.muted).toBe(true);
  });

  it('clip chạy 2×: đặt playbackRate, vị trí nguồn tiến gấp đôi timeline, lệch tính theo timeline', () => {
    const { video, update } = setup();
    const fast = { ...span, speed: 2 };

    update(5.5, true, 0, [fast]);
    expect(video).toMatchObject({ playbackRate: 2, currentTime: 9, paused: false });

    // Lệch 0,2 giây nguồn = 0,1 giây timeline: chưa tua.
    video.currentTime = 10.2;
    update(6, true, 16, [fast]);
    expect(video.currentTime).toBeCloseTo(10.2);

    // Lệch 0,4 giây nguồn = 0,2 giây timeline: tua về đúng chỗ.
    video.currentTime = 10.4;
    update(6, true, 32, [fast]);
    expect(video.currentTime).toBeCloseTo(10);
  });

  it('áp mức tiếng (âm lượng nhân fade) mỗi lần đồng bộ, kẹp trong 0..1', () => {
    const { video, update } = setup();

    update(6, true, 0, [{ ...span, volume: 0.35 }]);
    expect(video.volume).toBe(0.35);

    update(6.1, true, 16, [{ ...span, volume: 1.4 }]);
    expect(video.volume).toBe(1);
  });
});
