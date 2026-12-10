import { describe, expect, it } from 'vitest';
import {
  clampSize,
  defaultEditorLayout,
  libraryWidthRange,
  parseEditorLayout,
  timelineHeightRange,
} from './editor-layout';

describe('clampSize', () => {
  it('giữ kích thước trong khoảng cho phép và làm tròn pixel', () => {
    expect(clampSize(100, libraryWidthRange)).toBe(240);
    expect(clampSize(900, libraryWidthRange)).toBe(560);
    expect(clampSize(321.6, libraryWidthRange)).toBe(322);
  });
});

describe('parseEditorLayout', () => {
  it('dùng mặc định khi chưa lưu hoặc dữ liệu hỏng', () => {
    expect(parseEditorLayout(null)).toEqual(defaultEditorLayout);
    expect(parseEditorLayout('{hỏng')).toEqual(defaultEditorLayout);
    expect(parseEditorLayout('42')).toEqual(defaultEditorLayout);
  });

  it('đọc kích thước đã lưu và kẹp giá trị ngoài khoảng', () => {
    expect(
      parseEditorLayout(
        JSON.stringify({ libraryWidth: 400, isLibraryCollapsed: true, timelineHeight: 5000 }),
      ),
    ).toEqual({
      libraryWidth: 400,
      isLibraryCollapsed: true,
      timelineHeight: timelineHeightRange.maximum,
    });
  });

  it('bỏ qua trường sai kiểu', () => {
    expect(
      parseEditorLayout(
        JSON.stringify({ libraryWidth: '400', isLibraryCollapsed: 'có', timelineHeight: null }),
      ),
    ).toEqual(defaultEditorLayout);
  });
});
