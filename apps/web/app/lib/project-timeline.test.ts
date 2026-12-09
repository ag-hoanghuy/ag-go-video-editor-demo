import { describe, expect, it } from 'vitest';
import type { LocalMediaItem } from './local-media';
import { fromProjectTimeline, getProjectSaveKey, toProjectTimeline } from './project-timeline';
import { mainTimelineTrackId, type TimelineTrack } from './timeline-tracks';

function media(id: string, assetId: string | null): LocalMediaItem {
  return {
    id,
    kind: 'video',
    name: `${id}.mp4`,
    size: 1,
    contentType: 'video/mp4',
    file: null,
    objectUrl: `blob:${id}`,
    duration: 10,
    thumbnailUrl: null,
    status: 'ready',
    errorMessage: null,
    assetId,
    proxyStatus: null,
    upload: { status: 'uploaded', progress: 100, errorMessage: null },
  };
}

const tracks: TimelineTrack[] = [
  {
    id: mainTimelineTrackId,
    muted: false,
    clips: [{ id: 'c1', mediaId: 'local-1', kind: 'video', start: 0, trimStart: 1, trimEnd: 6 }],
  },
  {
    id: 'overlay',
    muted: true,
    clips: [{ id: 'c2', mediaId: 'asset-2', kind: 'image', start: 2, trimStart: 0, trimEnd: 5 }],
  },
];

describe('toProjectTimeline', () => {
  it('đổi id tạm của tệp vừa nhập sang assetId trên máy chủ', () => {
    const timeline = toProjectTimeline(tracks, [
      media('local-1', 'asset-1'),
      media('asset-2', 'asset-2'),
    ]);

    expect(timeline?.tracks.map((track) => track.clips.map((clip) => clip.assetId))).toEqual([
      ['asset-1'],
      ['asset-2'],
    ]);
    expect(timeline?.tracks[1]).toMatchObject({ id: 'overlay', muted: true });
  });

  it('tệp chưa tải lên xong (chưa có assetId) thì chưa lưu được', () => {
    expect(toProjectTimeline(tracks, [media('local-1', null)])).toBeNull();
  });

  it('clip mở từ dự án mà thư viện chưa nạp kịp thì giữ nguyên assetId', () => {
    expect(
      toProjectTimeline(tracks, [media('local-1', 'asset-1')])?.tracks[1]?.clips[0]?.assetId,
    ).toBe('asset-2');
  });
});

describe('fromProjectTimeline', () => {
  it('mở lại dự án: clip tham chiếu mục thư viện bằng assetId, giữ vị trí và điểm cắt', () => {
    const timeline = toProjectTimeline(tracks, [media('local-1', 'asset-1')])!;
    const reopened = fromProjectTimeline(timeline);

    expect(reopened[0]?.clips[0]).toEqual({
      id: 'c1',
      mediaId: 'asset-1',
      kind: 'video',
      start: 0,
      trimStart: 1,
      trimEnd: 6,
    });
    expect(reopened[1]).toMatchObject({ id: 'overlay', muted: true });
  });

  it('dữ liệu thiếu track chính thì mở thành timeline trống thay vì hỏng', () => {
    expect(fromProjectTimeline({ tracks: [] })).toEqual([
      { id: mainTimelineTrackId, clips: [], muted: false },
    ]);
  });
});

describe('getProjectSaveKey', () => {
  it('đổi tên hoặc timeline thì khóa khác nhau để biết cần lưu', () => {
    const timeline = { tracks: [{ id: mainTimelineTrackId, muted: false, clips: [] }] };

    expect(getProjectSaveKey('A', timeline)).toBe(getProjectSaveKey('A', timeline));
    expect(getProjectSaveKey('A', timeline)).not.toBe(getProjectSaveKey('B', timeline));
  });
});
