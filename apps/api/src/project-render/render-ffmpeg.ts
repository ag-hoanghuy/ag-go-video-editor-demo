import type { RenderAudioLayer, RenderMediaLayer, RenderPlan } from './render-plan';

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

// Độ dài đoạn nguồn cần đọc của một lớp (giây).
function sourceDuration(layer: RenderMediaLayer | RenderAudioLayer): string {
  return formatNumber(layer.duration * layer.speed);
}

/*
 * atempo đổi tốc độ mà giữ cao độ giọng. FFmpeg cũ chỉ nhận 0,5..2 cho mỗi atempo nên tách thành chuỗi
 * nhân lại đúng tốc độ (ví dụ 0,1 = 0,5 × 0,5 × 0,5 × 0,8).
 */
export function atempoFilters(speed: number): string[] {
  const filters: string[] = [];
  let remaining = speed;

  while (remaining < 0.5) {
    filters.push('atempo=0.5');
    remaining /= 0.5;
  }

  while (remaining > 2) {
    filters.push('atempo=2');
    remaining /= 2;
  }

  if (Math.abs(remaining - 1) > 0.0001) {
    filters.push(`atempo=${formatNumber(remaining)}`);
  }

  return filters;
}

/*
 * Tiếng của clip: đưa về 48 kHz stereo, đổi tốc độ, áp âm lượng và fade theo thời gian trong clip trên
 * timeline (input đã bắt đầu từ điểm cắt nên mốc 0 là đầu clip), rồi dời tới vị trí trên timeline.
 */
function audioFilter(
  input: number,
  layer: RenderMediaLayer | RenderAudioLayer,
  label: number,
): string {
  const { volume, fadeIn, fadeOut } = layer.audio;
  const chain = [
    `aformat=sample_rates=${audioSampleRate}:channel_layouts=stereo`,
    ...atempoFilters(layer.speed),
  ];

  if (volume < 1) {
    chain.push(`volume=${formatNumber(volume)}`);
  }

  if (fadeIn > 0) {
    chain.push(`afade=t=in:st=0:d=${formatNumber(fadeIn)}`);
  }

  if (fadeOut > 0) {
    chain.push(
      `afade=t=out:st=${formatNumber(layer.duration - fadeOut)}:d=${formatNumber(fadeOut)}`,
    );
  }

  chain.push(`adelay=delays=${Math.round(layer.start * 1000)}:all=1`);
  return `[${input}:a]${chain.join(',')}[audio${label}]`;
}

/*
 * Lật, độ trong suốt rồi xoay quanh tâm (dương là chiều kim đồng hồ như web). Xoay cần kênh alpha để góc
 * trống trong suốt; khung sau xoay to ra (rotw/roth) nhưng overlay vẫn neo theo tâm nên vị trí không lệch.
 */
function appearanceFilters(layer: RenderMediaLayer): string[] {
  const { rotation = 0, flipX, flipY, opacity = 1 } = layer.transform;
  const filters = [...(flipX ? ['hflip'] : []), ...(flipY ? ['vflip'] : [])];

  if (opacity < 1 || rotation % 360 !== 0) {
    filters.push('format=rgba');
  }

  if (opacity < 1) {
    filters.push(`colorchannelmixer=aa=${formatNumber(Math.max(0, opacity))}`);
  }

  if (rotation % 360 !== 0) {
    const radians = formatNumber((rotation * Math.PI) / 180);
    filters.push(`rotate=${radians}:ow=rotw(${radians}):oh=roth(${radians}):c=none`);
  }

  return filters;
}

function mediaInput(layer: RenderMediaLayer, file: string, fps: number): string[] {
  /*
   * -ss trước -i: ffmpeg nhảy thẳng tới đoạn cần dùng; ảnh lặp thành video đủ dài clip.
   * Mỗi video giải mã 1 luồng vì nhiều lớp video giải mã cùng lúc.
   */
  return layer.kind === 'video'
    ? [
        '-threads',
        '1',
        '-ss',
        formatNumber(layer.sourceStart),
        '-t',
        sourceDuration(layer),
        '-i',
        file,
      ]
    : ['-loop', '1', '-framerate', String(fps), '-t', formatNumber(layer.duration), '-i', file];
}

// Dời khung hình tới vị trí trên timeline; clip đổi tốc độ thì giãn/nén mốc thời gian theo tốc độ.
function timingFilter(layer: RenderMediaLayer, start: string): string {
  return layer.speed === 1
    ? `setpts=PTS-STARTPTS+${start}/TB`
    : `setpts=(PTS-STARTPTS)/${formatNumber(layer.speed)}+${start}/TB`;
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
    `color=c=0x${plan.background.slice(1)}:s=${width}x${height}:r=${plan.fps}:d=${total}[base]`,
    `anullsrc=r=${audioSampleRate}:cl=stereo,atrim=duration=${total}[silence]`,
  ];
  const audioLabels = ['[silence]'];
  let video = '[base]';
  let inputIndex = 0;
  let layerIndex = 0;

  plan.tracks.forEach((track, trackIndex) => {
    for (const layer of track.layers) {
      if (layer.type === 'text' || (layer.type === 'audio' && track.muted)) {
        continue;
      }

      const file = files.mediaFiles.get(layer.assetId);

      if (!file) {
        throw new Error(`Thiếu tệp nguồn của asset ${layer.assetId}.`);
      }

      if (layer.type === 'audio') {
        const input = inputIndex++;
        const label = layerIndex++;
        inputs.push(
          '-ss',
          formatNumber(layer.sourceStart),
          '-t',
          sourceDuration(layer),
          '-i',
          file,
        );
        filters.push(audioFilter(input, layer, label));
        audioLabels.push(`[audio${label}]`);
        continue;
      }

      const input = inputIndex++;
      const label = layerIndex++;
      const start = formatNumber(layer.start);
      const end = formatNumber(layer.start + layer.duration);
      const boxWidth = Math.max(2, Math.round(width * layer.transform.scale));
      const boxHeight = Math.max(2, Math.round(height * layer.transform.scale));
      const centerX = formatNumber(width / 2 + (layer.transform.x * width) / 2);
      const centerY = formatNumber(height / 2 - (layer.transform.y * height) / 2);

      const layerFilters = [
        `scale=w=${boxWidth}:h=${boxHeight}:force_original_aspect_ratio=decrease`,
        'setsar=1',
        ...appearanceFilters(layer),
        timingFilter(layer, start),
      ];

      inputs.push(...mediaInput(layer, file, plan.fps));
      filters.push(
        `[${input}:v]${layerFilters.join(',')}[layer${label}]`,
        `${video}[layer${label}]overlay=x=${centerX}-w/2:y=${centerY}-h/2:eof_action=pass:enable='gte(t,${start})*lt(t,${end})'[video${label}]`,
      );
      video = `[video${label}]`;

      if (!track.muted && layer.kind === 'video' && files.audioAssetIds.has(layer.assetId)) {
        filters.push(audioFilter(input, layer, label));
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
