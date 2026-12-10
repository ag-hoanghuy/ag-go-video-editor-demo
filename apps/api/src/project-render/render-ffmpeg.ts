import type { RenderMediaLayer, RenderPlan } from './render-plan';

export interface RenderInputFiles {
  // Đường dẫn tương đối với thư mục làm việc của ffmpeg.
  mediaFiles: ReadonlyMap<string, string>;
  // Asset video có track tiếng; video không tiếng thì không lấy [n:a] (ffmpeg sẽ báo lỗi).
  audioAssetIds: ReadonlySet<string>;
  // Tệp .ass của từng track có chữ, theo chỉ số track trong plan.
  subtitleFiles: ReadonlyMap<number, string>;
  outputFile: string;
}

const audioSampleRate = 48000;

function formatNumber(value: number): string {
  return Number(value.toFixed(4)).toString();
}

function mediaInput(layer: RenderMediaLayer, file: string, fps: number): string[] {
  const duration = formatNumber(layer.duration);

  /*
   * -ss trước -i: ffmpeg nhảy thẳng tới đoạn cần dùng; ảnh lặp thành video đủ dài clip.
   * Mỗi video giải mã 1 luồng vì nhiều lớp video giải mã cùng lúc.
   */
  return layer.kind === 'video'
    ? ['-threads', '1', '-ss', formatNumber(layer.sourceStart), '-t', duration, '-i', file]
    : ['-loop', '1', '-framerate', String(fps), '-t', duration, '-i', file];
}

/*
 * Lớp chỉ hiện trong [start, end) như phần xem trước.
 * Mỗi clip media là một input riêng, thu về khung vừa khít (scale 1 như object-fit: contain) nhân scale,
 * dời PTS tới thời điểm trên timeline rồi phủ lên lớp dưới quanh tâm theo x, y (y dương là lên trên).
 * Chữ của mỗi track vẽ ngay sau media cùng track để giữ đúng thứ tự lớp.
 */
// threads giới hạn số luồng filter và mã hóa để không chiếm hết CPU của máy chủ dùng chung.
export function buildRenderArguments(
  plan: RenderPlan,
  files: RenderInputFiles,
  threads: number,
): string[] {
  const { width, height } = plan.canvas;
  const threadCount = String(threads);
  const total = formatNumber(plan.durationSeconds);
  const inputs: string[] = [];
  const filters = [
    `color=c=black:s=${width}x${height}:r=${plan.fps}:d=${total}[base]`,
    `anullsrc=r=${audioSampleRate}:cl=stereo,atrim=duration=${total}[silence]`,
  ];
  const audioLabels = ['[silence]'];
  let video = '[base]';
  let inputIndex = 0;
  let layerIndex = 0;

  plan.tracks.forEach((track, trackIndex) => {
    for (const layer of track.layers) {
      if (layer.type !== 'media') {
        continue;
      }

      const file = files.mediaFiles.get(layer.assetId);

      if (!file) {
        throw new Error(`Thiếu tệp nguồn của asset ${layer.assetId}.`);
      }

      const input = inputIndex++;
      const label = layerIndex++;
      const start = formatNumber(layer.start);
      const end = formatNumber(layer.start + layer.duration);
      const boxWidth = Math.max(2, Math.round(width * layer.transform.scale));
      const boxHeight = Math.max(2, Math.round(height * layer.transform.scale));
      const centerX = formatNumber(width / 2 + (layer.transform.x * width) / 2);
      const centerY = formatNumber(height / 2 - (layer.transform.y * height) / 2);

      inputs.push(...mediaInput(layer, file, plan.fps));
      filters.push(
        `[${input}:v]scale=w=${boxWidth}:h=${boxHeight}:force_original_aspect_ratio=decrease,setsar=1,setpts=PTS-STARTPTS+${start}/TB[layer${label}]`,
        `${video}[layer${label}]overlay=x=${centerX}-w/2:y=${centerY}-h/2:eof_action=pass:enable='gte(t,${start})*lt(t,${end})'[video${label}]`,
      );
      video = `[video${label}]`;

      if (!track.muted && layer.kind === 'video' && files.audioAssetIds.has(layer.assetId)) {
        const delay = Math.round(layer.start * 1000);
        filters.push(
          `[${input}:a]aformat=sample_rates=${audioSampleRate}:channel_layouts=stereo,adelay=delays=${delay}:all=1[audio${label}]`,
        );
        audioLabels.push(`[audio${label}]`);
      }
    }

    const subtitleFile = files.subtitleFiles.get(trackIndex);

    if (subtitleFile) {
      filters.push(`${video}ass=filename=${subtitleFile}[text${trackIndex}]`);
      video = `[text${trackIndex}]`;
    }
  });

  filters.push(`${video}format=yuv420p[videoOut]`);
  // normalize=0: mỗi clip giữ nguyên âm lượng như khi xem trước, không bị chia nhỏ theo số track.
  filters.push(
    `${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=first:normalize=0[audioOut]`,
  );

  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    ...inputs,
    '-filter_complex_threads',
    threadCount,
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[videoOut]',
    '-map',
    '[audioOut]',
    '-t',
    total,
    '-r',
    String(plan.fps),
    '-threads',
    threadCount,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '21',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    files.outputFile,
  ];
}
