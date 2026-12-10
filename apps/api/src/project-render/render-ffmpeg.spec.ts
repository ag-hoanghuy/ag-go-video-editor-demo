import { describe, expect, it } from 'vitest';
import { buildRenderArguments } from './render-ffmpeg';
import type { RenderPlan } from './render-plan';

const plan: RenderPlan = {
  canvas: { width: 1920, height: 1080 },
  fps: 30,
  durationSeconds: 6.5,
  assetIds: ['main', 'silent', 'image'],
  tracks: [
    {
      muted: false,
      layers: [
        {
          type: 'media',
          assetId: 'main',
          kind: 'video',
          start: 0,
          duration: 4,
          sourceStart: 1.25,
          transform: { scale: 1, x: 0, y: 0 },
        },
        {
          type: 'media',
          assetId: 'silent',
          kind: 'video',
          start: 4,
          duration: 2.5,
          sourceStart: 0,
          transform: { scale: 1, x: 0, y: 0 },
        },
      ],
    },
    {
      muted: false,
      layers: [
        {
          type: 'text',
          start: 1,
          duration: 2,
          text: { content: 'Chào', size: 10, color: '#FFFFFF', bold: false },
          transform: { scale: 1, x: 0, y: 0 },
        },
      ],
    },
    {
      muted: true,
      layers: [
        {
          type: 'media',
          assetId: 'image',
          kind: 'image',
          start: 2,
          duration: 3,
          sourceStart: 0,
          transform: { scale: 0.4, x: 0.5, y: 0.5 },
        },
        {
          type: 'media',
          assetId: 'main',
          kind: 'video',
          start: 5,
          duration: 1,
          sourceStart: 0,
          transform: { scale: 0.5, x: -0.5, y: 0 },
        },
      ],
    },
  ],
};

const args = buildRenderArguments(
  plan,
  {
    mediaFiles: new Map([
      ['main', 'media/main.mp4'],
      ['silent', 'media/silent.mp4'],
      ['image', 'media/logo.png'],
    ]),
    audioAssetIds: new Set(['main']),
    subtitleFiles: new Map([[1, 'text-1.ass']]),
    outputFile: 'output.mp4',
  },
  2,
);
const filters = args[args.indexOf('-filter_complex') + 1]?.split(';') ?? [];

describe('buildRenderArguments', () => {
  it('mỗi clip là một input: video nhảy tới điểm cắt, ảnh lặp đủ thời lượng; giới hạn luồng', () => {
    expect(args.join(' ')).toContain(
      '-threads 1 -ss 1.25 -t 4 -i media/main.mp4 -threads 1 -ss 0 -t 2.5 -i media/silent.mp4 -loop 1 -framerate 30 -t 3 -i media/logo.png -threads 1 -ss 0 -t 1 -i media/main.mp4 -filter_complex_threads 2 -filter_complex',
    );
  });

  it('nền đen đúng khung và thời lượng, xuất H.264/AAC mở nhanh', () => {
    expect(filters[0]).toBe('color=c=black:s=1920x1080:r=30:d=6.5[base]');
    expect(args.slice(args.indexOf('-map')).join(' ')).toBe(
      '-map [videoOut] -map [audioOut] -t 6.5 -r 30 -threads 2 -c:v libx264 -preset veryfast -crf 21 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart output.mp4',
    );
  });

  it('thu phóng vừa khung nhân scale và đặt tâm theo x, y (y dương là lên trên)', () => {
    expect(filters).toContain(
      '[2:v]scale=w=768:h=432:force_original_aspect_ratio=decrease,setsar=1,setpts=PTS-STARTPTS+2/TB[layer2]',
    );
    expect(filters).toContain(
      "[text1][layer2]overlay=x=1440-w/2:y=270-h/2:eof_action=pass:enable='gte(t,2)*lt(t,5)'[video2]",
    );
    expect(filters).toContain(
      "[video2][layer3]overlay=x=480-w/2:y=540-h/2:eof_action=pass:enable='gte(t,5)*lt(t,6)'[video3]",
    );
  });

  it('chữ của track vẽ sau media cùng track, trước các track phía trên', () => {
    expect(filters).toContain('[video1]ass=filename=text-1.ass[text1]');
    expect(filters.indexOf('[video1]ass=filename=text-1.ass[text1]')).toBeLessThan(
      filters.findIndex((filter) => filter.includes('[layer2]overlay')),
    );
  });

  it('chỉ trộn tiếng của video có tiếng trên track không tắt tiếng, giữ nguyên âm lượng', () => {
    expect(filters).toContain(
      '[0:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=delays=0:all=1[audio0]',
    );
    expect(filters.some((filter) => filter.startsWith('[1:a]'))).toBe(false);
    expect(filters.some((filter) => filter.startsWith('[3:a]'))).toBe(false);
    expect(filters.at(-1)).toBe(
      '[silence][audio0]amix=inputs=2:duration=first:normalize=0[audioOut]',
    );
  });
});
