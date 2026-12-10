import { describe, expect, it } from 'vitest';
import { parseTimelineZoom } from './timeline-zoom-storage';

describe('parseTimelineZoom', () => {
  it('đọc mức zoom đã lưu', () => {
    expect(parseTimelineZoom('12.5')).toBe(12.5);
  });

  it('chưa lưu hoặc giá trị hỏng thì về vừa khung', () => {
    expect(parseTimelineZoom(null)).toBeNull();
    expect(parseTimelineZoom('')).toBeNull();
    expect(parseTimelineZoom('abc')).toBeNull();
    expect(parseTimelineZoom('-3')).toBeNull();
  });
});
