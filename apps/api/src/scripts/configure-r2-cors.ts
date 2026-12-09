import type { CORSRule } from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { loadR2Config } from '../storage/r2.config';
import { StorageService } from '../storage/storage.service';

function readCorsOrigins(): string[] {
  const value = process.env.R2_CORS_ORIGINS ?? process.env.WEB_URL ?? '';
  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error('Cần R2_CORS_ORIGINS hoặc WEB_URL để cấu hình CORS cho R2.');
  }

  return origins;
}

// Web PUT tệp trực tiếp lên R2 và đọc khung hình video lên canvas (cần CORS) bằng URL ký.
function createEditorCorsRules(origins: string[]): CORSRule[] {
  return [
    {
      AllowedOrigins: origins,
      AllowedMethods: ['GET', 'HEAD', 'PUT'],
      AllowedHeaders: ['content-type', 'range'],
      MaxAgeSeconds: 3600,
    },
  ];
}

// R2 có thể trả rule kèm trường mặc định khác thứ tự, nên so theo method + origin.
function getRuleKey(rule: CORSRule): string {
  return JSON.stringify([
    [...(rule.AllowedMethods ?? [])].sort(),
    [...(rule.AllowedOrigins ?? [])].sort(),
  ]);
}

function describeRule(rule: CORSRule): string {
  return `${(rule.AllowedMethods ?? []).join('/')} từ ${(rule.AllowedOrigins ?? []).join(', ')}`;
}

async function main(): Promise<void> {
  const storageService = new StorageService(loadR2Config(new ConfigService()));
  const editorRules = createEditorCorsRules(readCorsOrigins());
  const editorRuleKeys = new Set(editorRules.map(getRuleKey));
  const existingRules = await storageService.getBucketCorsRules();
  // Giữ nguyên rule của ứng dụng khác dùng chung bucket, chỉ thay rule của editor.
  const otherRules = existingRules.filter((rule) => !editorRuleKeys.has(getRuleKey(rule)));
  const nextRules = [...otherRules, ...editorRules];

  await storageService.putBucketCorsRules(nextRules);

  console.log(
    `Đã giữ ${otherRules.length} rule CORS sẵn có và đặt ${editorRules.length} rule cho editor:`,
  );
  for (const rule of editorRules) {
    console.log(`- ${describeRule(rule)}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? `Không cấu hình được CORS: ${error.name}` : error);
  process.exitCode = 1;
});
