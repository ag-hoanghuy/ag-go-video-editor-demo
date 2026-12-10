import type { ProjectCanvas } from '@ag-go-video-editor/shared';
import type { RenderTextLayer } from './render-plan';

/*
 * Chữ được vẽ bằng libass (filter ass của ffmpeg): tự xuống dòng, đủ dấu tiếng Việt, vị trí theo tâm.
 * Cỡ chữ web = size × (cao khung / 108) px, giống phần xem trước.
 */
const textSizeToCanvasHeightRatio = 1 / 108;
// libass đặt cỡ chữ bằng ascent + descent của font; với Arial là 2288/2048 em (đã đo khi dựng thử).
const assFontSizePerPixel = 2288 / 2048;
// Web cho chữ xuống dòng ở 90% bề rộng khung: lề trái/phải mỗi bên 5%.
const wrapMarginRatio = 0.05;
const textFont = 'Arial';

function formatNumber(value: number): string {
  return Number(value.toFixed(2)).toString();
}

// Thời điểm ASS dạng H:MM:SS.cc (phần trăm giây).
function formatAssTime(seconds: number): string {
  const centiseconds = Math.max(0, Math.round(seconds * 100));
  const hours = Math.floor(centiseconds / 360_000);
  const minutes = Math.floor((centiseconds % 360_000) / 6000);
  const wholeSeconds = Math.floor((centiseconds % 6000) / 100);
  const fraction = centiseconds % 100;
  const pad = (value: number) => String(value).padStart(2, '0');

  return `${hours}:${pad(minutes)}:${pad(wholeSeconds)}.${pad(fraction)}`;
}

// Màu ASS viết ngược &HBBGGRR&.
function toAssColor(color: string): string {
  const hex = /^#[0-9a-f]{6}$/i.test(color) ? color.slice(1) : 'ffffff';
  return `&H${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}&`.toUpperCase();
}

/*
 * Giữ nguyên nội dung người dùng gõ: { } là khối lệnh ASS nên escape; chèn ký tự nối từ (U+2060) sau
 * dấu \ để "\n", "\N", "\h" không bị hiểu là lệnh; xuống dòng thật đổi thành \N.
 */
function escapeAssText(content: string): string {
  return content
    .replace(/\r\n?/g, '\n')
    .replace(/\\/g, '\\⁠')
    .replace(/[{}]/g, (brace) => `\\${brace}`)
    .replace(/\n/g, '\\N');
}

function dialogue(layer: RenderTextLayer, canvas: ProjectCanvas): string {
  const fontPixels = layer.text.size * canvas.height * textSizeToCanvasHeightRatio;
  const centerX = canvas.width / 2 + (layer.transform.x * canvas.width) / 2;
  const centerY = canvas.height / 2 - (layer.transform.y * canvas.height) / 2;
  const overrides = [
    `\\pos(${formatNumber(centerX)},${formatNumber(centerY)})`,
    `\\fs${formatNumber(fontPixels * assFontSizePerPixel)}`,
    `\\b${layer.text.bold ? 1 : 0}`,
    `\\c${toAssColor(layer.text.color)}`,
  ].join('');

  return `Dialogue: 0,${formatAssTime(layer.start)},${formatAssTime(layer.start + layer.duration)},Default,,0,0,0,,{${overrides}}${escapeAssText(layer.text.content)}`;
}

export function buildTrackSubtitles(layers: RenderTextLayer[], canvas: ProjectCanvas): string {
  const margin = Math.round(canvas.width * wrapMarginRatio);

  // WrapStyle 1: xuống dòng khi chạm lề như trình duyệt; Alignment 5: neo giữa khối chữ vào \pos.
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${canvas.width}`,
    `PlayResY: ${canvas.height}`,
    'WrapStyle: 1',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${textFont},48,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,${margin},${margin},0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...layers.map((layer) => dialogue(layer, canvas)),
    '',
  ].join('\n');
}
