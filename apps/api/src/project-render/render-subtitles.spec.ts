import { describe, expect, it } from 'vitest';
import type { RenderTextLayer } from './render-plan';
import { buildTrackSubtitles } from './render-subtitles';

const layer: RenderTextLayer = {
  type: 'text',
  start: 61.234,
  duration: 2.5,
  text: { content: 'Xin chào {A}\\n\ndòng 2', size: 10, color: '#FFCC00', bold: true },
  transform: { scale: 1, x: 0.5, y: -0.6 },
};

describe('buildTrackSubtitles', () => {
  const ass = buildTrackSubtitles([layer], { width: 1920, height: 1080 });

  it('khai báo khung, xuống dòng ở 90% bề rộng và neo giữa khối chữ', () => {
    expect(ass).toContain('PlayResX: 1920\nPlayResY: 1080\nWrapStyle: 1');
    expect(ass).toContain('Style: Default,Arial,48,');
    expect(ass).toContain(',0,0,1,0,0,5,96,96,0,1');
  });

  it('quy đổi thời điểm, vị trí, cỡ, đậm, màu và giữ nguyên nội dung người dùng gõ', () => {
    // Tâm x = 960 + 0,5 × 960; y = 540 + 0,6 × 540; cỡ 10 × 1080 / 108 = 100 px × 2288/2048.
    expect(ass).toContain(
      'Dialogue: 0,0:01:01.23,0:01:03.73,Default,,0,0,0,,{\\pos(1440,864)\\fs111.72\\b1\\c&H00CCFF&}Xin chào \\{A\\}\\⁠n\\Ndòng 2',
    );
  });

  it('chữ thường dùng \\b0 và màu sai định dạng thì về trắng', () => {
    const plain = buildTrackSubtitles(
      [{ ...layer, text: { ...layer.text, bold: false, color: 'red' } }],
      { width: 1080, height: 1920 },
    );

    expect(plain).toContain('\\b0\\c&HFFFFFF&');
    expect(plain).toContain(',0,0,1,0,0,5,54,54,0,1');
  });
});
