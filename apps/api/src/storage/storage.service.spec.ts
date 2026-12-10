import 'reflect-metadata';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import type { R2Config } from './r2.config';
import { StorageService } from './storage.service';

// Giá trị giả, không phải thông tin truy cập thật; client S3 được thay bằng bản giả nên không gọi mạng.
const config: R2Config = {
  accountId: 'test-account',
  accessKeyId: 'test-access-key',
  secretAccessKey: 'test-secret-key',
  bucket: 'test-bucket',
  endpoint: 'https://example.invalid',
  presignedUrlTtlSeconds: 60,
  playbackUrlTtlSeconds: 60,
};

function connectionReset(): Error {
  return Object.assign(new Error('aborted'), { code: 'ECONNRESET' });
}

function createService(body: PassThrough): StorageService {
  const service = new StorageService(config);
  Object.assign(service, { client: { send: async () => ({ Body: body }) } });
  return service;
}

describe('StorageService đọc từ R2', () => {
  it('kết nối bị ngắt sau khi đã đọc xong không làm sập tiến trình', async () => {
    const body = Object.assign(new PassThrough(), {
      transformToByteArray: async () => new Uint8Array([1, 2]),
    });
    const service = createService(body);

    await expect(service.readObjectStart('assets/a/original.mp4', 2)).resolves.toEqual(
      new Uint8Array([1, 2]),
    );
    expect(() => body.emit('error', connectionReset())).not.toThrow();
  });

  it('luồng mở lười vẫn báo lỗi cho bên đang đọc', async () => {
    const body = new PassThrough();
    const service = createService(body);
    const stream = service.openObjectStream('assets/a/original.mp4');
    const reading = (async () => {
      for await (const chunk of stream) {
        expect(chunk).toBeDefined();
      }
    })();

    body.write(Buffer.from('dữ liệu'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    body.destroy(connectionReset());

    await expect(reading).rejects.toThrow('aborted');
  });
});
