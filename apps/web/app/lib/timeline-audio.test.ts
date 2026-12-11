import { describe, expect, it } from 'vitest';
import { getClipAudioGain, getClipAudioSettings, getMaximumClipFade } from './timeline-audio';

// Clip dùng giây 10–30 của nguồn (dài 20 giây), âm lượng 80%, fade in 2 giây, fade out 4 giây.
const clip = { trimStart: 10, trimEnd: 30, volume: 0.8, fadeIn: 2, fadeOut: 4 };

describe('âm lượng và fade của clip', () => {
  it('mặc định đủ tiếng, không fade', () => {
    expect(getClipAudioSettings({ trimStart: 0, trimEnd: 5 })).toEqual({
      volume: 1,
      fadeIn: 0,
      fadeOut: 0,
    });
    expect(getClipAudioGain({ trimStart: 0, trimEnd: 5 }, 2)).toBe(1);
  });

  it('tăng dần trong fade in, giữ âm lượng ở giữa, giảm dần về 0 ở cuối fade out', () => {
    expect(getClipAudioGain(clip, 10)).toBe(0);
    expect(getClipAudioGain(clip, 11)).toBeCloseTo(0.4);
    expect(getClipAudioGain(clip, 20)).toBeCloseTo(0.8);
    expect(getClipAudioGain(clip, 28)).toBeCloseTo(0.4);
    expect(getClipAudioGain(clip, 30)).toBe(0);
  });

  it('fade tối đa 10 giây và không quá nửa clip; âm lượng kẹp 0..1', () => {
    expect(getMaximumClipFade({ trimStart: 0, trimEnd: 6 })).toBe(3);
    expect(getMaximumClipFade({ trimStart: 0, trimEnd: 60 })).toBe(10);
    expect(
      getClipAudioSettings({ trimStart: 0, trimEnd: 6, volume: 1.5, fadeIn: 8, fadeOut: -1 }),
    ).toEqual({ volume: 1, fadeIn: 3, fadeOut: 0 });
  });
});

describe('fade của clip đổi tốc độ', () => {
  // Cùng 20 giây nguồn chạy 2× còn 10 giây trên timeline; fade tính theo giây trên timeline.
  const fast = { ...clip, speed: 2 };

  it('fade tối đa là nửa độ dài trên timeline', () => {
    expect(getMaximumClipFade(fast)).toBe(5);
    expect(getMaximumClipFade({ trimStart: 0, trimEnd: 4, speed: 0.5 })).toBe(4);
  });

  it('mức tiếng tính theo vị trí trên timeline: 2 giây nguồn = 1 giây timeline', () => {
    // Nguồn 12 = giây 1 trên timeline, nửa fade in 2 giây.
    expect(getClipAudioGain(fast, 12)).toBeCloseTo(0.4);
    // Nguồn 26 = còn 2 giây timeline tới cuối, nửa fade out 4 giây.
    expect(getClipAudioGain(fast, 26)).toBeCloseTo(0.4);
  });
});
