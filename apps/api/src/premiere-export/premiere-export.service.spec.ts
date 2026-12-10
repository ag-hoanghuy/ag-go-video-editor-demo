import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import type { ProjectResponse, ProjectTimeline } from '@ag-go-video-editor/shared';
import { inflateRawSync } from 'node:zlib';
import { Readable } from 'node:stream';
import type { Repository } from 'typeorm';
import { describe, expect, it } from 'vitest';
import type { AssetEntity } from '../assets/entities/asset.entity';
import type { FfmpegService, MediaAudioInfo } from '../ffmpeg/ffmpeg.service';
import { ProjectExportSourcesService } from '../project-export/project-export-sources.service';
import type { ProjectsService } from '../projects/projects.service';
import type { StorageService } from '../storage/storage.service';
import { PremiereExportService } from './premiere-export.service';

const projectId = '5cbf2d54-14d9-43a0-9a7c-4739c0570243';
const videoBytes = Buffer.from('VIDEO-BYTES-'.repeat(50));
const videoAsset = {
  id: '8a199cbc-55ae-4d41-8d14-84c67c0c7fc6',
  kind: 'video',
  filename: 'clip.mp4',
  sizeBytes: String(videoBytes.length),
  storageKey: 'assets/video/original.mp4',
  status: 'ready',
  durationSeconds: 10,
  width: 1920,
  height: 1080,
} as AssetEntity;

const timeline: ProjectTimeline = {
  tracks: [
    {
      id: 'main',
      muted: false,
      clips: [
        { id: 'a', kind: 'video', assetId: videoAsset.id, start: 0, trimStart: 1, trimEnd: 4 },
      ],
    },
  ],
};

function setup(probe: () => Promise<MediaAudioInfo | null>, assets: AssetEntity[] = [videoAsset]) {
  const opened: string[] = [];
  const projectsService = {
    getProject: async (id: string) =>
      ({ id, name: 'Phim thử', timeline }) as unknown as ProjectResponse,
  };
  const assetRepository = {
    findBy: async () => assets.filter((asset) => asset.status === 'ready'),
  };
  const storageService = {
    createPresignedGetUrl: async () => ({ url: 'https://example.invalid/clip.mp4', expiresIn: 60 }),
    openObjectStream: (key: string) => {
      opened.push(key);
      return Readable.from([videoBytes]);
    },
  };
  const exportSources = new ProjectExportSourcesService(
    projectsService as unknown as ProjectsService,
    assetRepository as unknown as Repository<AssetEntity>,
    storageService as unknown as StorageService,
  );
  const service = new PremiereExportService(
    exportSources,
    storageService as unknown as StorageService,
    { probeAudio: probe } as unknown as FfmpegService,
  );

  return { opened, service };
}

// Đọc các mục trong ZIP (archiver nén deflate hoặc lưu nguyên) mà không cần thêm thư viện giải nén.
async function readZip(stream: Readable): Promise<Map<string, Buffer>> {
  const chunks: Buffer[] = [];

  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk as Buffer));
  }

  const zip = Buffer.concat(chunks);
  const entries = new Map<string, Buffer>();
  let offset = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const total = zip.readUInt16LE(offset + 10);
  offset = zip.readUInt32LE(offset + 16);

  for (let index = 0; index < total; index++) {
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
    const dataStart =
      localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
    const data = zip.subarray(dataStart, dataStart + compressedSize);
    entries.set(name, method === 8 ? inflateRawSync(data) : data);
    offset += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

describe('PremiereExportService', () => {
  it('tạo ZIP gồm hướng dẫn, XML trỏ media tương đối và tệp gốc lấy từ R2', async () => {
    const { opened, service } = setup(async () => ({ channels: 2, sampleRate: 48000 }));

    const file = await service.createExport(projectId);
    const entries = await readZip(file.stream);
    const xml = entries.get('Phim_thu-5cbf2d54/Phim_thu-5cbf2d54.xml')?.toString('utf8') ?? '';

    expect(file.fileName).toBe('Phim_thu-5cbf2d54-Premiere.zip');
    expect([...entries.keys()]).toEqual([
      'HUONG-DAN.txt',
      'Phim_thu-5cbf2d54/Phim_thu-5cbf2d54.xml',
      'Phim_thu-5cbf2d54/media/clip-8a199cbc.mp4',
    ]);
    expect(entries.get('Phim_thu-5cbf2d54/media/clip-8a199cbc.mp4')?.equals(videoBytes)).toBe(true);
    expect(opened).toEqual([videoAsset.storageKey]);
    expect(xml).toContain('<name>Phim thử</name>');
    expect(xml).toContain('<pathurl>media/clip-8a199cbc.mp4</pathurl>');
    expect(xml).toContain(
      '<samplerate>48000</samplerate></samplecharacteristics><channelcount>2</channelcount>',
    );
    expect(entries.get('HUONG-DAN.txt')?.toString('utf8')).toContain('File > Import');
  });

  it('không đọc được thông tin tiếng thì vẫn xuất, không kèm track tiếng', async () => {
    const { service } = setup(async () => {
      throw new Error('ffprobe lỗi');
    });

    const entries = await readZip((await service.createExport(projectId)).stream);
    const xml = entries.get('Phim_thu-5cbf2d54/Phim_thu-5cbf2d54.xml')?.toString('utf8') ?? '';

    expect(xml).toContain('<clipitem id="clipitem-1">');
    expect(xml).not.toContain('<sourcetrack>');
  });

  it('kiểm tra trước báo lỗi tiếng Việt khi tệp không còn sẵn sàng', async () => {
    const { service } = setup(async () => null, [{ ...videoAsset, status: 'failed' }]);

    await expect(service.checkExport(projectId)).rejects.toThrow(BadRequestException);
    await expect(service.checkExport(projectId)).rejects.toThrow(/đã bị xóa/);
  });
});
