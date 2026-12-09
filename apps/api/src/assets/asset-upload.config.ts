import type { ConfigService } from '@nestjs/config';

const defaultMaximumUploadBytes = 20 * 1024 * 1024 * 1024;

export interface AssetUploadConfig {
  maximumUploadBytes: number;
}

export const ASSET_UPLOAD_CONFIG = Symbol('ASSET_UPLOAD_CONFIG');

export function loadAssetUploadConfig(configService: ConfigService): AssetUploadConfig {
  const value = configService.get<unknown>('ASSET_MAX_UPLOAD_BYTES');

  if (value === undefined || value === '') {
    return { maximumUploadBytes: defaultMaximumUploadBytes };
  }

  const maximumUploadBytes = Number(value);

  if (!Number.isSafeInteger(maximumUploadBytes) || maximumUploadBytes <= 0) {
    throw new Error('ASSET_MAX_UPLOAD_BYTES phải là số nguyên dương (đơn vị byte).');
  }

  return { maximumUploadBytes };
}
