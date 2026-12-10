import { describe, expect, it } from 'vitest';
import { canvasPresets, findCanvasPreset, getOriginalCanvas, isSameCanvas } from './canvas';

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
