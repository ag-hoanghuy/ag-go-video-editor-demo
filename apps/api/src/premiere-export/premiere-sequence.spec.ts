import type { ProjectTimeline } from '@ag-go-video-editor/shared';
import { describe, expect, it } from 'vitest';
import {
  PremiereExportError,
  toPremiereSequence,
  type PremiereSourceAsset,
} from './premiere-sequence';

const projectId = '5cbf2d54-14d9-43a0-9a7c-4739c0570243';
const video: PremiereSourceAsset = {
  id: '8a199cbc-55ae-4d41-8d14-84c67c0c7fc6',
  kind: 'video',
  filename: 'Phim chính.mp4',
  width: 1920,
  height: 1080,
  durationSeconds: 10,
};
const vertical: PremiereSourceAsset = {
  id: '4e41883d-3e91-49d6-953c-f1dc4ab44df3',
  kind: 'video',
  filename: 'doc.mp4',
  width: 2160,
  height: 3840,
  durationSeconds: 20,
};
const image: PremiereSourceAsset = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'image',
  filename: 'anh.png',
  width: 800,
  height: 600,
  durationSeconds: null,
};
const assets = new Map([video, vertical, image].map((asset) => [asset.id, asset]));
const stereo = { channels: 2, sampleRate: 48000 };

function project(timeline: ProjectTimeline) {
  return { id: projectId, name: 'Phim giới thiệu', timeline };
}

describe('toPremiereSequence', () => {
  it('chuyển track, khung hình, vị trí, chữ và thông tin tiếng', () => {
    const sequence = toPremiereSequence(
      project({
        tracks: [
          {
            id: 'main',
            muted: false,
            clips: [
              { id: 'a', kind: 'video', assetId: video.id, start: 0, trimStart: 2, trimEnd: 8 },
              { id: 'b', kind: 'image', assetId: image.id, start: 6, trimStart: 0, trimEnd: 5 },
            ],
          },
          {
            id: 'overlay',
            muted: true,
            clips: [
              {
                id: 'c',
                kind: 'video',
                assetId: vertical.id,
                start: 1,
                trimStart: 0,
                trimEnd: 4,
                transform: { scale: 0.4, x: 0.5, y: 0.5 },
              },
              {
                id: 'd',
                kind: 'text',
                start: 5,
                trimStart: 0,
                trimEnd: 2,
                text: { content: 'Xin chào', size: 10, color: '#FFCC00', bold: true },
              },
            ],
          },
          { id: 'empty', muted: false, clips: [] },
        ],
      }),
      assets,
      new Map([
        [video.id, stereo],
        [vertical.id, null],
      ]),
    );

    expect(sequence.name).toBe('Phim giới thiệu');
    expect(sequence.packageName).toBe('Phim_gioi_thieu-5cbf2d54');
    expect(sequence.canvas).toEqual({ width: 1920, height: 1080 });
    expect(sequence.media).toEqual([
      {
        assetId: video.id,
        file: 'Phim_chinh-8a199cbc.mp4',
        kind: 'video',
        width: 1920,
        height: 1080,
        durationFrames: 300,
        audio: stereo,
      },
      {
        assetId: image.id,
        file: 'anh-11111111.png',
        kind: 'image',
        width: 800,
        height: 600,
        durationFrames: 324000,
        audio: null,
      },
      {
        assetId: vertical.id,
        file: 'doc-4e41883d.mp4',
        kind: 'video',
        width: 2160,
        height: 3840,
        durationFrames: 600,
        audio: null,
      },
    ]);
    expect(sequence.tracks).toEqual([
      {
        muted: false,
        items: [
          {
            type: 'media',
            assetId: video.id,
            startFrame: 0,
            endFrame: 180,
            inFrame: 60,
            transform: { scale: 1, x: 0, y: 0 },
          },
          {
            type: 'media',
            assetId: image.id,
            startFrame: 180,
            endFrame: 330,
            inFrame: 0,
            transform: { scale: 1, x: 0, y: 0 },
          },
        ],
      },
      {
        muted: true,
        items: [
          {
            type: 'media',
            assetId: vertical.id,
            startFrame: 30,
            endFrame: 150,
            inFrame: 0,
            transform: { scale: 0.4, x: 0.5, y: 0.5 },
          },
          {
            type: 'text',
            startFrame: 150,
            endFrame: 210,
            text: { content: 'Xin chào', size: 10, color: '#FFCC00', bold: true },
            transform: { scale: 1, x: 0, y: 0 },
          },
        ],
      },
    ]);
  });

  it('bỏ qua track âm thanh (chưa xuất sang Premiere), không đòi tệp nhạc trong thư viện', () => {
    const sequence = toPremiereSequence(
      project({
        tracks: [
          {
            id: 'main',
            muted: false,
            clips: [
              { id: 'a', kind: 'image', assetId: image.id, start: 0, trimStart: 0, trimEnd: 5 },
            ],
          },
          {
            id: 'music',
            kind: 'audio',
            muted: false,
            clips: [
              {
                id: 'm',
                kind: 'audio',
                assetId: '99999999-9999-4999-8999-999999999999',
                start: 0,
                trimStart: 0,
                trimEnd: 30,
                volume: 0.5,
              },
            ],
          },
        ],
      }),
      assets,
      new Map(),
    );

    expect(sequence.tracks).toHaveLength(1);
    expect(sequence.media.map((item) => item.assetId)).toEqual([image.id]);
  });

  it('cắt đoạn vượt độ dài video và dời clip chồng 1 khung do làm tròn', () => {
    const sequence = toPremiereSequence(
      project({
        canvas: { width: 1080, height: 1920 },
        tracks: [
          {
            id: 'main',
            muted: false,
            clips: [
              { id: 'a', kind: 'video', assetId: video.id, start: 0, trimStart: 0, trimEnd: 1.02 },
              { id: 'b', kind: 'video', assetId: video.id, start: 1.01, trimStart: 8, trimEnd: 12 },
            ],
          },
        ],
      }),
      assets,
      new Map(),
    );

    expect(sequence.canvas).toEqual({ width: 1080, height: 1920 });
    expect(sequence.tracks[0]?.items).toMatchObject([
      { startFrame: 0, endFrame: 31, inFrame: 0 },
      { startFrame: 31, endFrame: 90, inFrame: 241 },
    ]);
  });

  it('báo lỗi tiếng Việt khi tệp đã bị xóa hoặc dự án trống', () => {
    const missing = project({
      tracks: [
        {
          id: 'main',
          muted: false,
          clips: [{ id: 'a', kind: 'video', assetId: 'gone', start: 0, trimStart: 0, trimEnd: 1 }],
        },
      ],
    });

    expect(() => toPremiereSequence(missing, assets, new Map())).toThrow(PremiereExportError);
    expect(() => toPremiereSequence(missing, assets, new Map())).toThrow(/đã bị xóa/);
    expect(() =>
      toPremiereSequence(
        project({ tracks: [{ id: 'main', muted: false, clips: [] }] }),
        assets,
        new Map(),
      ),
    ).toThrow(/chưa có clip/);
  });
});
