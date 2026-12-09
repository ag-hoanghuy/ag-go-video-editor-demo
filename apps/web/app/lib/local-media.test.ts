import type { AssetResponse } from '@ag-go-video-editor/shared';
import { describe, expect, it } from 'vitest';
import { createLibraryMediaItem } from './local-media';

const videoAsset: AssetResponse = {
  id: 'asset-1',
  kind: 'video',
  filename: 'clip.mp4',
  contentType: 'video/mp4',
  sizeBytes: 1024,
  status: 'ready',
  durationSeconds: 20,
  width: 1920,
  height: 1080,
  videoCodec: 'h264',
  contentUrl: 'https://bucket.example/original.mp4?signed',
  thumbnailUrl: 'https://bucket.example/thumbnail.jpg?signed',
  createdAt: '2026-12-09T00:00:00.000Z',
};

describe('createLibraryMediaItem', () => {
  it('video có sẵn thumbnail và thời lượng từ máy chủ thì sẵn sàng ngay', () => {
    expect(createLibraryMediaItem(videoAsset)).toMatchObject({
      status: 'ready',
      duration: 20,
      thumbnailUrl: videoAsset.thumbnailUrl,
      objectUrl: videoAsset.contentUrl,
    });
  });

  it('video thiếu thumbnail thì để trình duyệt tự tạo như trước', () => {
    expect(createLibraryMediaItem({ ...videoAsset, thumbnailUrl: null })).toMatchObject({
      status: 'processing',
      thumbnailUrl: null,
    });
  });

  it('ảnh dùng chính tệp ảnh làm thumbnail', () => {
    const imageAsset: AssetResponse = {
      ...videoAsset,
      kind: 'image',
      contentType: 'image/png',
      durationSeconds: null,
      thumbnailUrl: null,
      contentUrl: 'https://bucket.example/original.png?signed',
    };

    expect(createLibraryMediaItem(imageAsset)).toMatchObject({
      status: 'ready',
      thumbnailUrl: imageAsset.contentUrl,
    });
  });

  it('tệp tải dở không có thumbnail', () => {
    expect(
      createLibraryMediaItem({ ...videoAsset, status: 'uploading', contentUrl: null }),
    ).toMatchObject({ status: 'error', thumbnailUrl: null, upload: { status: 'interrupted' } });
  });
});
