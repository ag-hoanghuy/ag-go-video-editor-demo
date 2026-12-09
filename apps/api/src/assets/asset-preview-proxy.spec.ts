import { describe, expect, it } from 'vitest';
import {
  inspectMp4Layout,
  needsPreviewProxy,
  type PreviewProxyCandidate,
} from './asset-preview-proxy';

function atom(type: string, size: number): Uint8Array {
  const bytes = new Uint8Array(Math.max(size, 8));
  new DataView(bytes.buffer).setUint32(0, size);
  bytes.set(
    [...type].map((character) => character.charCodeAt(0)),
    4,
  );
  return bytes;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const result = new Uint8Array(total);
  let offset = 0;

  for (const part of parts) {
    result.set(part, offset);
    offset += part.byteLength;
  }

  return result;
}

const lightVideo: PreviewProxyCandidate = {
  videoCodec: 'h264',
  width: 1920,
  height: 1080,
  durationSeconds: 60,
  sizeBytes: 45_000_000,
};
const seekableLayout = { hasMoovBeforeMdat: true, isFragmented: false };

describe('inspectMp4Layout', () => {
  it('nhận ra moov đặt trước mdat (faststart)', () => {
    expect(inspectMp4Layout(concat(atom('ftyp', 28), atom('moov', 64), atom('mdat', 16)))).toEqual({
      hasMoovBeforeMdat: true,
      isFragmented: false,
    });
  });

  it('moov nằm sau mdat thì không thấy trong phần đầu file', () => {
    expect(
      inspectMp4Layout(concat(atom('ftyp', 28), atom('free', 8), atom('mdat', 178_571_230))),
    ).toEqual({ hasMoovBeforeMdat: false, isFragmented: false });
  });

  it('nhận ra MP4 phân mảnh có moof', () => {
    expect(
      inspectMp4Layout(
        concat(atom('ftyp', 28), atom('moov', 808), atom('moof', 2104), atom('mdat', 30_454_253)),
      ),
    ).toEqual({ hasMoovBeforeMdat: true, isFragmented: true });
  });

  it('dữ liệu hỏng hoặc quá ngắn không làm vòng lặp treo', () => {
    expect(inspectMp4Layout(new Uint8Array([0, 0, 0, 2, 102, 116, 121, 112]))).toEqual({
      hasMoovBeforeMdat: false,
      isFragmented: false,
    });
    expect(inspectMp4Layout(new Uint8Array(3))).toEqual({
      hasMoovBeforeMdat: false,
      isFragmented: false,
    });
  });
});

describe('needsPreviewProxy', () => {
  it('video H.264 1080p bitrate vừa phải, faststart thì phát thẳng file gốc', () => {
    expect(needsPreviewProxy(lightVideo, seekableLayout)).toBe(false);
  });

  it('video dọc 1080x1920 vẫn phát thẳng', () => {
    expect(needsPreviewProxy({ ...lightVideo, width: 1080, height: 1920 }, seekableLayout)).toBe(
      false,
    );
  });

  it('tạo proxy cho 4K, HEVC, bitrate cao, moov ở cuối hoặc MP4 phân mảnh', () => {
    expect(needsPreviewProxy({ ...lightVideo, width: 2160, height: 3840 }, seekableLayout)).toBe(
      true,
    );
    expect(needsPreviewProxy({ ...lightVideo, videoCodec: 'hevc' }, seekableLayout)).toBe(true);
    expect(
      needsPreviewProxy(
        { ...lightVideo, sizeBytes: 145_000_000, durationSeconds: 20 },
        seekableLayout,
      ),
    ).toBe(true);
    expect(needsPreviewProxy(lightVideo, { hasMoovBeforeMdat: false, isFragmented: false })).toBe(
      true,
    );
    expect(needsPreviewProxy(lightVideo, { hasMoovBeforeMdat: true, isFragmented: true })).toBe(
      true,
    );
  });
});
