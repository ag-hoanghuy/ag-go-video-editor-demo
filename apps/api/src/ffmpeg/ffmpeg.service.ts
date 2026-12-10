import { Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { availableParallelism, constants, setPriority } from 'node:os';

interface ProcessResult {
  stdout: string;
}

interface ProcessOptions {
  cwd?: string;
  signal?: AbortSignal;
  lowPriority?: boolean;
  onStdout?: (chunk: string) => void;
}

export interface RenderVideoOptions {
  // Đường dẫn trong arguments là tương đối với cwd để filter (vd. ass) không phải escape ổ đĩa Windows.
  cwd: string;
  signal: AbortSignal;
  // Số nhân CPU tối đa; chỉ giới hạn cứng được trên Linux (taskset).
  maxCores: number;
  onProgress: (renderedSeconds: number) => void;
}

interface TrimVideoOptions {
  inputPath: string;
  outputPath: string;
  start: number;
  end: number;
}

interface ExtractVideoThumbnailOptions {
  input: string;
  outputPath: string;
  atSeconds: number;
  maximumSize: number;
}

interface CreatePreviewProxyOptions {
  input: string;
  outputPath: string;
  maximumShortSide: number;
  maximumBitrate: string;
  bufferSize: string;
}

interface CreateBlankImageOptions {
  outputPath: string;
  width: number;
  height: number;
}

export interface MediaProbeResult {
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  videoCodec: string | null;
  hasAudio: boolean;
}

export interface MediaAudioInfo {
  channels: number;
  sampleRate: number;
}

interface FfprobeOutput {
  format?: { duration?: string };
  streams?: Array<{
    codec_type?: string;
    codec_name?: string;
    width?: number;
    height?: number;
    channels?: number;
    sample_rate?: string;
  }>;
}

const maximumProcessOutputLength = 64 * 1024;

function parsePositiveNumber(value: unknown): number | null {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function appendProcessOutput(currentOutput: string, chunk: Buffer): string {
  return `${currentOutput}${chunk.toString('utf8')}`.slice(-maximumProcessOutputLength);
}

function formatSeconds(value: number): string {
  return value.toFixed(6).replace(/\.?0+$/, '');
}

@Injectable()
export class FfmpegService {
  async probeDuration(inputPath: string): Promise<number> {
    const result = await this.runProcess('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      inputPath,
    ]);
    const duration = Number(result.stdout.trim());

    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('ffprobe không trả về thời lượng video hợp lệ.');
    }

    return duration;
  }

  // input có thể là URL ký tạm: ffprobe chỉ đọc phần header bằng HTTP range, không tải cả file.
  async probeMedia(input: string): Promise<MediaProbeResult> {
    const result = await this.runProcess('ffprobe', [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      input,
    ]);
    const output = JSON.parse(result.stdout) as FfprobeOutput;
    const videoStream = output.streams?.find((stream) => stream.codec_type === 'video');

    return {
      durationSeconds: parsePositiveNumber(output.format?.duration),
      width: parsePositiveNumber(videoStream?.width),
      height: parsePositiveNumber(videoStream?.height),
      videoCodec: videoStream?.codec_name ?? null,
      hasAudio: output.streams?.some((stream) => stream.codec_type === 'audio') ?? false,
    };
  }

  // Gói xuất Premiere phải khai báo track tiếng nên cần biết tệp có tiếng không; null là không có.
  async probeAudio(input: string): Promise<MediaAudioInfo | null> {
    const result = await this.runProcess('ffprobe', [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_streams',
      '-select_streams',
      'a:0',
      input,
    ]);
    const stream = (JSON.parse(result.stdout) as FfprobeOutput).streams?.[0];
    const channels = parsePositiveNumber(stream?.channels);
    const sampleRate = parsePositiveNumber(stream?.sample_rate);

    return channels && sampleRate ? { channels, sampleRate } : null;
  }

  // Đặt -ss trước -i để ffmpeg nhảy thẳng tới vị trí bằng HTTP range, không đọc từ đầu file.
  async extractVideoThumbnail(options: ExtractVideoThumbnailOptions): Promise<void> {
    await this.runProcess('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-ss',
      formatSeconds(options.atSeconds),
      '-i',
      options.input,
      '-frames:v',
      '1',
      '-vf',
      `scale=${options.maximumSize}:${options.maximumSize}:force_original_aspect_ratio=decrease`,
      '-q:v',
      '4',
      options.outputPath,
    ]);
  }

  async createBlankImage(options: CreateBlankImageOptions): Promise<void> {
    await this.runProcess('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=black:s=${options.width}x${options.height}`,
      '-frames:v',
      '1',
      options.outputPath,
    ]);
  }

  // Proxy xem trước: cạnh ngắn tối đa maximumShortSide, keyframe mỗi giây và moov ở đầu file để tua nhanh.
  async createPreviewProxy(options: CreatePreviewProxyOptions): Promise<void> {
    const shortSide = options.maximumShortSide;

    await this.runProcess('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      options.input,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-map_metadata',
      '-1',
      '-vf',
      `scale=w='if(gt(iw,ih),-2,min(${shortSide},iw))':h='if(gt(iw,ih),min(${shortSide},ih),-2)'`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-maxrate',
      options.maximumBitrate,
      '-bufsize',
      options.bufferSize,
      '-force_key_frames',
      'expr:gte(t,n_forced*1)',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      options.outputPath,
    ]);
  }

  async trimVideo(options: TrimVideoOptions): Promise<void> {
    const selectedDuration = options.end - options.start;

    await this.runProcess('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      options.inputPath,
      '-ss',
      formatSeconds(options.start),
      '-t',
      formatSeconds(selectedDuration),
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-movflags',
      '+faststart',
      options.outputPath,
    ]);
  }

  /*
   * ffmpeg ghi tiến độ dạng "out_time_us=..." ra stdout nhờ -progress pipe:1. Chạy ở mức ưu tiên thấp
   * nhất để website/database trên cùng máy chủ luôn được CPU trước.
   */
  async renderVideo(arguments_: string[], options: RenderVideoOptions): Promise<void> {
    const ffmpegArguments = ['-progress', 'pipe:1', '-nostats', ...arguments_];
    const cores = Math.max(1, Math.min(options.maxCores, availableParallelism()));
    // Cờ -threads chỉ giới hạn từng bộ giải mã/mã hóa; taskset chặn cả tiến trình trong N nhân đầu.
    const [executable, processArguments] =
      process.platform === 'linux'
        ? ['taskset', ['--cpu-list', `0-${cores - 1}`, 'ffmpeg', ...ffmpegArguments]]
        : ['ffmpeg', ffmpegArguments];
    let pending = '';

    await this.runProcess(executable, processArguments, {
      cwd: options.cwd,
      signal: options.signal,
      lowPriority: true,
      onStdout: (chunk) => {
        const lines = `${pending}${chunk}`.split('\n');
        pending = lines.pop() ?? '';

        for (const line of lines) {
          const match = /^out_time_us=(\d+)/.exec(line.trim());

          if (match) {
            options.onProgress(Number(match[1]) / 1_000_000);
          }
        }
      },
    });
  }

  private runProcess(
    executable: string,
    arguments_: string[],
    options: ProcessOptions = {},
  ): Promise<ProcessResult> {
    return new Promise((resolve, reject) => {
      if (options.signal?.aborted) {
        reject(new Error(`${executable} đã bị hủy.`));
        return;
      }

      const childProcess = spawn(executable, arguments_, {
        cwd: options.cwd,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      const kill = () => childProcess.kill('SIGKILL');

      if (options.lowPriority && childProcess.pid !== undefined) {
        try {
          setPriority(childProcess.pid, constants.priority.PRIORITY_LOW);
        } catch {
          // Không hạ được ưu tiên (thiếu quyền, tiến trình đã thoát) thì vẫn chạy bình thường.
        }
      }

      options.signal?.addEventListener('abort', kill, { once: true });
      childProcess.once('close', () => options.signal?.removeEventListener('abort', kill));
      childProcess.stdout.on('data', (chunk: Buffer) => {
        stdout = appendProcessOutput(stdout, chunk);
        options.onStdout?.(chunk.toString('utf8'));
      });
      childProcess.stderr.on('data', (chunk: Buffer) => {
        stderr = appendProcessOutput(stderr, chunk);
      });
      childProcess.once('error', () => {
        reject(new Error(`Không thể khởi chạy ${executable}.`));
      });
      childProcess.once('close', (exitCode) => {
        if (exitCode === 0) {
          resolve({ stdout });
          return;
        }

        const detail = stderr.trim() || `exit code ${exitCode ?? 'unknown'}`;
        reject(new Error(`${executable} xử lý thất bại: ${detail}`));
      });
    });
  }
}
