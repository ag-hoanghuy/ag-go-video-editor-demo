import { describe, expect, it } from 'vitest';
import type { TimelineClip } from './timeline';
import {
  fromCanvasPixels,
  getLayerTransformStyle,
  getMediaLayerBox,
  getOverlayLayersAt,
  getOverlayVideoSpans,
  maximumOverlayVideoLayers,
  toCanvasPixels,
} from './timeline-layers';
import { mainTimelineTrackId, type TimelineTrack } from './timeline-tracks';

function clip(
  id: string,
  start: number,
  duration: number,
  kind: TimelineClip['kind'] = 'video',
): TimelineClip {
  return {
    id,
    mediaId: kind === 'text' ? '' : `m-${id}`,
    kind,
    start,
    trimStart: 1,
    trimEnd: 1 + duration,
  };
}

function tracks(...overlays: TimelineClip[][]): TimelineTrack[] {
  return [
    { id: mainTimelineTrackId, clips: [clip('main', 0, 30)], muted: false },
    ...overlays.map((clips, index) => ({ id: `t${index}`, clips, muted: index === 1 })),
  ];
}

describe('getOverlayLayersAt', () => {
  it('trả về lớp phủ đang hiện, bỏ track chính, xếp từ dưới lên', () => {
    const layers = getOverlayLayersAt(
      tracks([clip('a', 2, 5)], [clip('t', 0, 10, 'text')], [clip('b', 20, 5)]),
      3,
    );

    expect(layers.map((layer) => [layer.clip.id, layer.trackIndex, layer.muted])).toEqual([
      ['a', 1, false],
      ['t', 2, true],
    ]);
  });

  it('quá số lớp video giới hạn thì chỉ giữ các lớp video cao nhất, chữ vẫn hiện', () => {
    const overlays = Array.from({ length: maximumOverlayVideoLayers + 2 }, (_, index) => [
      clip(`v${index}`, 0, 10),
    ]);
    const layers = getOverlayLayersAt(tracks(...overlays, [clip('text', 0, 10, 'text')]), 1);

    expect(
      layers.filter((layer) => layer.clip.kind === 'video').map((layer) => layer.clip.id),
    ).toEqual(['v2', 'v3', 'v4', 'v5']);
    expect(layers.at(-1)?.clip.id).toBe('text');
  });
});

describe('getOverlayVideoSpans', () => {
  it('gồm video phủ đang hiện và video sắp hiện trong 1,5 giây để nạp trước', () => {
    const spans = getOverlayVideoSpans(
      tracks([clip('a', 2, 5), clip('b', 8, 4)], [clip('c', 20, 2)]),
      6.8,
    );

    expect(spans).toEqual([
      { id: 'a', mediaId: 'm-a', start: 2, end: 7, sourceStart: 1, muted: false },
      { id: 'b', mediaId: 'm-b', start: 8, end: 12, sourceStart: 1, muted: false },
    ]);
  });
});

describe('quy đổi vị trí và kích thước', () => {
  const frame = { width: 1600, height: 900 };

  it('media vừa khít khung ở scale 1 rồi dời theo x, y (y dương là lên trên)', () => {
    expect(getMediaLayerBox({ scale: 1, x: 0, y: 0 }, frame, 9 / 16)).toMatchObject({
      centerX: 800,
      centerY: 450,
      width: 506.25,
      height: 900,
    });
    expect(getMediaLayerBox({ scale: 0.5, x: 0.5, y: 0.5 }, frame, 16 / 9)).toMatchObject({
      centerX: 1200,
      centerY: 225,
      width: 800,
      height: 450,
    });
  });

  it('CSS dời theo nửa khung rồi thu phóng quanh tâm', () => {
    expect(getLayerTransformStyle({ scale: 0.5, x: 0.5, y: 0.5 }, frame)).toBe(
      'translate(400px, -225px) scale(0.5)',
    );
  });

  it('đổi qua lại giữa toạ độ chuẩn hoá và pixel của khung dự án', () => {
    const canvas = { width: 1920, height: 1080 };

    expect(toCanvasPixels({ scale: 1, x: 0.5, y: -0.25 }, canvas)).toEqual({ x: 480, y: -135 });
    expect(fromCanvasPixels({ x: 480, y: -135 }, canvas)).toEqual({ x: 0.5, y: -0.25 });
  });
});
