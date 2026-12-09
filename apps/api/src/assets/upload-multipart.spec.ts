import { describe, expect, it } from 'vitest';
import {
  getCompletedPartNumbers,
  getMultipartLayout,
  hasAllExpectedParts,
} from './upload-multipart';

const mebibyte = 1024 * 1024;

describe('getMultipartLayout', () => {
  it('dùng phần tối thiểu 16 MiB cho tệp vừa', () => {
    expect(getMultipartLayout(200 * mebibyte)).toEqual({ partSize: 16 * mebibyte, partCount: 13 });
  });

  it('tăng kích thước phần để không vượt 10.000 phần', () => {
    const sizeBytes = 20 * 1024 * mebibyte * 10;
    const layout = getMultipartLayout(sizeBytes);

    expect(layout.partCount).toBeLessThanOrEqual(10_000);
    expect(layout.partSize % mebibyte).toBe(0);
    expect(layout.partSize * layout.partCount).toBeGreaterThanOrEqual(sizeBytes);
  });
});

describe('getCompletedPartNumbers', () => {
  const sizeBytes = 40 * mebibyte;

  it('chỉ nhận phần có đúng kích thước theo layout', () => {
    const parts = [
      { partNumber: 3, sizeBytes: 8 * mebibyte },
      { partNumber: 1, sizeBytes: 16 * mebibyte },
      { partNumber: 2, sizeBytes: 15 * mebibyte },
      { partNumber: 4, sizeBytes: 16 * mebibyte },
    ];

    expect(getCompletedPartNumbers(parts, sizeBytes)).toEqual([1, 3]);
  });
});

describe('hasAllExpectedParts', () => {
  const sizeBytes = 40 * mebibyte;
  const fullParts = [
    { partNumber: 1, sizeBytes: 16 * mebibyte },
    { partNumber: 2, sizeBytes: 16 * mebibyte },
    { partNumber: 3, sizeBytes: 8 * mebibyte },
  ];

  it('đủ phần đúng kích thước thì hoàn tất được', () => {
    expect(hasAllExpectedParts(fullParts, sizeBytes)).toBe(true);
  });

  it('thiếu phần hoặc thừa phần thì chưa hoàn tất', () => {
    expect(hasAllExpectedParts(fullParts.slice(0, 2), sizeBytes)).toBe(false);
    expect(hasAllExpectedParts([...fullParts, { partNumber: 4, sizeBytes: 1 }], sizeBytes)).toBe(
      false,
    );
  });
});
