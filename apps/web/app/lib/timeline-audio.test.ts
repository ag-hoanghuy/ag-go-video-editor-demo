import { describe, expect, it } from 'vitest';
import type { TimelineClip } from './timeline';
import {
  getBackgroundAudioSpans,
  TimelineAudioMixer,
  type TimelineAudioElement,
  type TimelineAudioSpan,
} from './timeline-audio';
import {
  flattenTimelineTracks,
  mainTimelineTrackId,
  toggleTimelineTrackMute,
  type TimelineTrack,
} from './timeline-tracks';

function clip(
  id: string,
  start: number,
  trimStart: number,
  trimEnd: number,
  kind: TimelineClip['kind'] = 'video',
): TimelineClip {
  return { id, mediaId: `media-${id}`, kind, start, trimStart, trimEnd };
}

// Người nói ở track chính A (0–20, nguồn bắt đầu từ giây 3); cảnh minh họa C (5–9) và ảnh P (12–15) phủ lên.
function tracks(): TimelineTrack[] {
  return [
    { id: mainTimelineTrackId, clips: [clip('a', 0, 3, 23)], muted: false },
    { id: 'overlay', clips: [clip('c', 5, 0, 4), clip('p', 12, 0, 3, 'image')], muted: false },
  ];
}

const spansOf = (items: TimelineTrack[]) =>
  getBackgroundAudioSpans(items, flattenTimelineTracks(items));

describe('getBackgroundAudioSpans', () => {
  it('clip bị lớp trên che vẫn có tiếng nền đúng vị trí nguồn', () => {
    expect(spansOf(tracks())).toEqual([
      { id: 'a@5', clipId: 'a', mediaId: 'media-a', start: 5, end: 9, sourceStart: 8 },
      { id: 'a@12', clipId: 'a', mediaId: 'media-a', start: 12, end: 15, sourceStart: 15 },
    ]);
  });

  it('track tắt tiếng thì không có tiếng nền', () => {
    expect(spansOf(toggleTimelineTrackMute(tracks(), mainTimelineTrackId))).toEqual([]);
  });

  it('ảnh và clip không bị che không tạo tiếng nền', () => {
    const single: TimelineTrack[] = [
      { id: mainTimelineTrackId, clips: [clip('a', 0, 0, 10)], muted: false },
      { id: 'overlay', clips: [clip('p', 20, 0, 5, 'image')], muted: false },
    ];

    expect(spansOf(single)).toEqual([]);
  });
});

class FakeAudio implements TimelineAudioElement {
  src = '';
  currentTime = 0;
  paused = true;
  preload = '';
  playCount = 0;
  released = false;

  play = async () => {
    this.paused = false;
    this.playCount += 1;
  };

  pause = () => {
    this.paused = true;
  };

  load = () => undefined;

  removeAttribute = (name: string) => {
    if (name === 'src') {
      this.src = '';
      this.released = true;
    }
  };
}

const span: TimelineAudioSpan = {
  id: 'a@5',
  clipId: 'a',
  mediaId: 'media-a',
  start: 5,
  end: 9,
  sourceStart: 8,
};
const mediaUrls = new Map([['media-a', 'blob:a']]);

function setupMixer() {
  const created: FakeAudio[] = [];
  const mixer = new TimelineAudioMixer(() => {
    const element = new FakeAudio();
    created.push(element);
    return element;
  });
  const update = (time: number, isPlaying: boolean, now: number, spans = [span]) =>
    mixer.update({ spans, mediaUrls, time, isPlaying, now });

  return { mixer, created, update };
}

describe('TimelineAudioMixer', () => {
  it('nạp trước tiếng nền 1,5 giây trước khi clip bị che, tua sẵn tới điểm bắt đầu', () => {
    const { created, update } = setupMixer();

    update(3, true, 0);
    expect(created).toHaveLength(0);

    update(4, true, 16);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      src: 'blob:a',
      currentTime: 8,
      paused: true,
      preload: 'auto',
    });
  });

  it('tới lúc bị che thì phát, lệch quá 0,25 giây mới tua lại', () => {
    const { created, update } = setupMixer();

    update(5.1, true, 0);
    const audio = created[0]!;
    expect(audio.paused).toBe(false);
    expect(audio.currentTime).toBeCloseTo(8.1);

    audio.currentTime = 9.25;
    update(6, true, 16);
    expect(audio.currentTime).toBeCloseTo(9.25);

    audio.currentTime = 9.5;
    update(6.1, true, 32);
    expect(audio.currentTime).toBeCloseTo(9.1);
  });

  it('timeline đứng yên quá 200 ms (hình chờ dữ liệu) thì dừng tiếng nền, chạy lại thì phát tiếp', () => {
    const { created, update } = setupMixer();

    update(6, true, 0);
    update(6, true, 150);
    expect(created[0]!.paused).toBe(false);

    update(6, true, 250);
    expect(created[0]!.paused).toBe(true);

    update(6.05, true, 300);
    expect(created[0]!.paused).toBe(false);
  });

  it('tạm dừng timeline thì dừng tiếng nhưng giữ thẻ để phát lại ngay', () => {
    const { created, update } = setupMixer();

    update(6, true, 0);
    update(6, false, 16);

    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ paused: true, released: false });
  });

  it('hết đoạn bị che hoặc tắt tiếng track (không còn span) thì giải phóng thẻ', () => {
    const { created, update } = setupMixer();

    update(6, true, 0);
    update(9.2, true, 16);
    expect(created[0]!.released).toBe(true);

    update(6, true, 32);
    update(6.1, true, 48, []);
    expect(created[1]!.released).toBe(true);
  });

  it('URL đổi (proxy làm xong) thì tạo lại thẻ với nguồn mới', () => {
    const { mixer, created } = setupMixer();

    mixer.update({ spans: [span], mediaUrls, time: 6, isPlaying: true, now: 0 });
    mixer.update({
      spans: [span],
      mediaUrls: new Map([['media-a', 'https://proxy']]),
      time: 6.02,
      isPlaying: true,
      now: 16,
    });

    expect(created[0]!.released).toBe(true);
    expect(created[1]).toMatchObject({ src: 'https://proxy', paused: false });
  });
});
