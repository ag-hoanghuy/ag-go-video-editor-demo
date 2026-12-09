import { describe, expect, it } from 'vitest';
import type { TimelineClip } from './timeline';
import { resolveTimelineDrop, snapTimelineClipStart, toTimelineDropTarget } from './timeline-drop';
import { mainTimelineTrackId, type TimelineTrack } from './timeline-tracks';

function clip(id: string, start: number, duration: number): TimelineClip {
  return { id, mediaId: `media-${id}`, kind: 'video', start, trimStart: 0, trimEnd: duration };
}

const tracks: TimelineTrack[] = [
  { id: mainTimelineTrackId, clips: [clip('a', 0, 10), clip('b', 10, 6)], muted: false },
  { id: 'overlay', clips: [clip('c', 4, 3)], muted: false },
];
// Bố cục dọc trên màn hình: vùng tạo track mới tới y=40, track phủ 40–90, track chính 96–160.
const lanes = [
  { trackId: 'overlay', top: 40, bottom: 90 },
  { trackId: mainTimelineTrackId, top: 96, bottom: 160 },
];
const base = {
  tracks,
  lanes,
  newTrackZoneBottom: 40,
  snapTargets: [] as number[],
  snapThresholdSeconds: 0.5,
};

describe('resolveTimelineDrop', () => {
  it('thả trên track chính chèn theo vị trí so với tâm clip', () => {
    expect(
      resolveTimelineDrop({
        ...base,
        pointerTime: 4,
        pointerY: 120,
        subject: { clipId: null, duration: 5, grabOffset: 0 },
      }),
    ).toEqual({ kind: 'main', index: 0, time: 0 });
    expect(
      resolveTimelineDrop({
        ...base,
        pointerTime: 12,
        pointerY: 120,
        subject: { clipId: null, duration: 5, grabOffset: 0 },
      }),
    ).toEqual({ kind: 'main', index: 1, time: 10 });
  });

  it('kéo clip trong track chính thì bỏ chính nó ra khi tính chỗ chèn', () => {
    expect(
      resolveTimelineDrop({
        ...base,
        pointerTime: 5,
        pointerY: 120,
        subject: { clipId: 'a', duration: 10, grabOffset: 5 },
      }),
    ).toEqual({ kind: 'main', index: 1, time: 6 });
  });

  it('thả trên track phủ đặt theo mép trái và báo khi phải tạo track mới', () => {
    expect(
      resolveTimelineDrop({
        ...base,
        pointerTime: 9,
        pointerY: 60,
        subject: { clipId: null, duration: 2, grabOffset: 1 },
      }),
    ).toEqual({ kind: 'track', trackId: 'overlay', start: 8, duration: 2, createsTrack: false });
    expect(
      resolveTimelineDrop({
        ...base,
        pointerTime: 5,
        pointerY: 60,
        subject: { clipId: null, duration: 2, grabOffset: 0 },
      }),
    ).toMatchObject({ kind: 'track', createsTrack: true });
  });

  it('kéo lên vùng trên cùng thì tạo track mới, không cho bắt đầu trước giây 0', () => {
    expect(
      resolveTimelineDrop({
        ...base,
        pointerTime: 1,
        pointerY: 20,
        subject: { clipId: null, duration: 2, grabOffset: 3 },
      }),
    ).toEqual({ kind: 'new-track', start: 0, duration: 2 });
  });

  it('chuột nằm giữa hai track thì chọn track gần nhất', () => {
    expect(
      resolveTimelineDrop({
        ...base,
        pointerTime: 12,
        pointerY: 94,
        subject: { clipId: null, duration: 1, grabOffset: 0 },
      }),
    ).toMatchObject({ kind: 'main' });
  });

  it('chuyển bản xem trước thành đích thả cho reducer', () => {
    expect(
      toTimelineDropTarget({
        kind: 'track',
        trackId: 'overlay',
        start: 8,
        duration: 2,
        createsTrack: false,
      }),
    ).toEqual({
      kind: 'track',
      trackId: 'overlay',
      start: 8,
    });
  });
});

describe('snapTimelineClipStart', () => {
  it('hút mép trái hoặc mép phải, chọn mép gần mốc hơn', () => {
    expect(snapTimelineClipStart(9.8, 2, [10], 0.5)).toBe(10);
    expect(snapTimelineClipStart(7.7, 2, [10], 0.5)).toBe(8);
    expect(snapTimelineClipStart(5, 2, [10], 0.5)).toBe(5);
  });
});
