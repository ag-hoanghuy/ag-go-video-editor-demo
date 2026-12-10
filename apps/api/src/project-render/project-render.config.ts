import type { ConfigService } from '@nestjs/config';

export interface ProjectRenderConfig {
  // Số video dựng cùng lúc; lượt khác xếp hàng.
  concurrency: number;
  // Số nhân CPU tối đa cho ffmpeg (Linux chặn cứng bằng taskset) và số luồng filter/mã hóa.
  threads: number;
  maximumDurationSeconds: number;
  maximumQueueLength: number;
  // Dung lượng ổ đĩa phải còn trống sau khi tính tệp gốc và MP4 dự kiến.
  diskReserveBytes: number;
}

export const PROJECT_RENDER_CONFIG = Symbol('PROJECT_RENDER_CONFIG');

// Mặc định cho VPS dùng chung với website khác: một lượt, 2 luồng, tối đa 10 phút.
const defaults: ProjectRenderConfig = {
  concurrency: 1,
  threads: 2,
  maximumDurationSeconds: 600,
  maximumQueueLength: 10,
  diskReserveBytes: 5 * 1024 * 1024 * 1024,
};

function readPositiveInteger(configService: ConfigService, name: string, fallback: number): number {
  const value = configService.get<unknown>(name);

  if (value === undefined || value === '') {
    return fallback;
  }

  const number = Number(value);

  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new Error(`${name} phải là số nguyên dương.`);
  }

  return number;
}

export function loadProjectRenderConfig(configService: ConfigService): ProjectRenderConfig {
  return {
    concurrency: readPositiveInteger(
      configService,
      'VIDEO_EXPORT_CONCURRENCY',
      defaults.concurrency,
    ),
    threads: readPositiveInteger(configService, 'VIDEO_EXPORT_THREADS', defaults.threads),
    maximumDurationSeconds: readPositiveInteger(
      configService,
      'VIDEO_EXPORT_MAX_DURATION_SECONDS',
      defaults.maximumDurationSeconds,
    ),
    maximumQueueLength: readPositiveInteger(
      configService,
      'VIDEO_EXPORT_MAX_QUEUE',
      defaults.maximumQueueLength,
    ),
    diskReserveBytes: readPositiveInteger(
      configService,
      'VIDEO_EXPORT_DISK_RESERVE_BYTES',
      defaults.diskReserveBytes,
    ),
  };
}
