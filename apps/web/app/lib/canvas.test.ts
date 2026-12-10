import { describe, expect, it } from 'vitest';
import {
  canvasPresets,
  findCanvasPreset,
  getOriginalCanvas,
  getRenderOutputOptions,
  isSameCanvas,
} from './canvas';

describe('canvasPresets', () => {
  it('xếp nhóm ngang trước dọc và vẫn có 4:5 cho dự án cũ', () => {
    expect(canvasPresets.map((preset) => preset.id)).toEqual([
      '16:9',
      '4:3',
      '2:1',
      '9:16',
      '1:1',
      '3:4',
      '4:5',
    ]);
    expect(findCanvasPreset({ width: 1080, height: 1350 })?.id).toBe('4:5');
    expect(findCanvasPreset({ width: 1000, height: 700 })).toBeNull();
  });

  it('mỗi tỉ lệ có kích thước đúng tỉ lệ ghi trên nhãn', () => {
    for (const preset of canvasPresets) {
      const [width, height] = preset.id.split(':').map(Number);
      expect(preset.width / preset.height).toBeCloseTo((width ?? 0) / (height ?? 1), 5);
    }
  });
});

describe('getOriginalCanvas', () => {
  it('lấy kích thước clip đầu tiên, chưa có kích thước thì không có khung gốc', () => {
    expect(getOriginalCanvas({ width: 2160, height: 3840 })).toEqual({ width: 2160, height: 3840 });
    expect(getOriginalCanvas({ width: null, height: 1080 })).toBeNull();
    expect(getOriginalCanvas(null)).toBeNull();
  });

  it('so khung theo đúng kích thước', () => {
    expect(isSameCanvas({ width: 1920, height: 1080 }, { width: 1920, height: 1080 })).toBe(true);
    expect(isSameCanvas(null, { width: 1920, height: 1080 })).toBe(false);
  });
});

describe('getRenderOutputOptions', () => {
  it('khung 1080 có 1080p và 720p theo cạnh ngắn, ngang lẫn dọc', () => {
    expect(getRenderOutputOptions({ width: 1920, height: 1080 })).toEqual([
      { resolution: 1080, label: '1080p', width: 1920, height: 1080 },
      { resolution: 720, label: '720p', width: 1280, height: 720 },
    ]);
    expect(getRenderOutputOptions({ width: 1080, height: 1350 })).toEqual([
      { resolution: 1080, label: '1080p', width: 1080, height: 1350 },
      { resolution: 720, label: '720p', width: 720, height: 900 },
    ]);
  });

  it('khung gốc 4K thu về 1080p; khung nhỏ không phóng to và chỉ còn một lựa chọn', () => {
    expect(getRenderOutputOptions({ width: 2160, height: 3840 })[0]).toEqual({
      resolution: 1080,
      label: '1080p',
      width: 1080,
      height: 1920,
    });
    expect(getRenderOutputOptions({ width: 1000, height: 562 })).toEqual([
      { resolution: 1080, label: '562p', width: 1000, height: 562 },
    ]);
  });
});
