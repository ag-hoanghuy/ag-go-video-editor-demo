import type {
  ProjectCanvas,
  ProjectTimeline,
  ProjectTimelineClip,
} from '@ag-go-video-editor/shared';
import type { AssetEntity } from '../assets/entities/asset.entity';
import {
  CapcutExportError,
  type MediaClip,
  type TextClip,
  type Timeline,
  type TimelineAsset,
  type TimelineTrack,
} from './core';

export type CapcutSourceAsset = Pick<
  AssetEntity,
  'id' | 'kind' | 'filename' | 'width' | 'height' | 'durationSeconds'
>;

interface CapcutSourceProject {
  id: string;
  name: string;
  timeline: ProjectTimeline;
}

const capcutFps = 30;
const defaultCanvas: ProjectCanvas = { width: 1920, height: 1080 };
const idSuffixLength = 8;
const maximumNameBaseLength = 64 - idSuffixLength - 1;
const maximumFileBaseLength = 60;

// CapCut chỉ nhận tên thư mục/tệp ASCII an toàn: bỏ dấu tiếng Việt, ký tự khác thành '_'.
function toAsciiSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Gắn đầu id để hai dự án trùng tên không ghi đè nhau trong thư mục nháp của CapCut.
export function toCapcutProjectName(projectName: string, projectId: string): string {
  const base = toAsciiSlug(projectName).slice(0, maximumNameBaseLength) || 'Du_an';
  return `${base}-${projectId.slice(0, idSuffixLength)}`;
}

export function toCapcutMediaFile(asset: Pick<AssetEntity, 'id' | 'filename'>): string {
  const dotIndex = asset.filename.lastIndexOf('.');
  const name = dotIndex > 0 ? asset.filename.slice(0, dotIndex) : asset.filename;
  const extension =
    dotIndex > 0
      ? asset.filename
          .slice(dotIndex + 1)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
      : '';
  const base = toAsciiSlug(name).slice(0, maximumFileBaseLength) || 'media';

  return `${base}-${asset.id.slice(0, idSuffixLength)}${extension ? `.${extension}` : ''}`;
}

const toMs = (seconds: number): number => Math.round(seconds * 1000);

function toTimelineAsset(asset: CapcutSourceAsset): TimelineAsset {
  if (!asset.width || !asset.height || (asset.kind === 'video' && !asset.durationSeconds)) {
    throw new CapcutExportError(
      `Tệp "${asset.filename}" chưa có đủ thông tin kích thước/thời lượng.`,
    );
  }

  return {
    id: asset.id,
    type: asset.kind,
    file: toCapcutMediaFile(asset),
    width: asset.width,
    height: asset.height,
    durationMs: asset.kind === 'video' ? (asset.durationSeconds ?? 0) * 1000 : undefined,
  };
}

interface ClipTiming {
  startMs: number;
  durationMs: number;
  sourceStartMs: number;
}

// Làm tròn mili-giây có thể khiến hai clip liền nhau chồng 1ms; dời clip sau tới cuối clip trước.
function toClipTiming(
  clip: ProjectTimelineClip,
  previousEndMs: number,
  assetDurationMs: number | null,
): ClipTiming | null {
  const rawStartMs = toMs(clip.start);
  const startMs = Math.max(rawStartMs, previousEndMs);
  const sourceStartMs = toMs(clip.trimStart) + startMs - rawStartMs;
  let endMs = toMs(clip.start + clip.trimEnd - clip.trimStart);

  if (assetDurationMs !== null) {
    endMs = Math.min(endMs, startMs + Math.floor(assetDurationMs - sourceStartMs));
  }

  const durationMs = endMs - startMs;
  return durationMs > 0 ? { startMs, durationMs, sourceStartMs } : null;
}

export function toCapcutTimeline(
  project: CapcutSourceProject,
  assets: ReadonlyMap<string, CapcutSourceAsset>,
): Timeline {
  const usedAssets = new Map<string, TimelineAsset>();
  const tracks: TimelineTrack[] = [];

  const useAsset = (assetId: string | undefined): TimelineAsset => {
    const source = assetId ? assets.get(assetId) : undefined;

    if (!source) {
      throw new CapcutExportError(
        'Dự án dùng tệp đã bị xóa khỏi thư viện. Gỡ clip đó rồi xuất lại.',
      );
    }

    const asset = usedAssets.get(source.id) ?? toTimelineAsset(source);
    usedAssets.set(source.id, asset);
    return asset;
  };

  // Mỗi track của dự án tách thành track media và track chữ vì CapCut không trộn hai loại.
  for (const track of project.timeline.tracks) {
    const mediaClips: MediaClip[] = [];
    const textClips: TextClip[] = [];
    let mediaEndMs = 0;
    let textEndMs = 0;

    for (const clip of [...track.clips].sort((left, right) => left.start - right.start)) {
      if (clip.kind === 'text') {
        const content = clip.text?.content ?? '';
        const timing = content.trim() ? toClipTiming(clip, textEndMs, null) : null;

        if (timing && clip.text) {
          textClips.push({
            text: content,
            startMs: timing.startMs,
            durationMs: timing.durationMs,
            size: clip.text.size,
            color: clip.text.color.toUpperCase(),
            bold: clip.text.bold,
            layout: { x: clip.transform?.x ?? 0, y: clip.transform?.y ?? 0 },
          });
          textEndMs = timing.startMs + timing.durationMs;
        }

        continue;
      }

      const asset = useAsset(clip.assetId);
      const timing = toClipTiming(
        clip,
        mediaEndMs,
        asset.type === 'video' ? (asset.durationMs ?? 0) : null,
      );

      if (!timing) {
        continue;
      }

      mediaClips.push({
        assetId: asset.id,
        startMs: timing.startMs,
        durationMs: timing.durationMs,
        ...(asset.type === 'video'
          ? { sourceStartMs: timing.sourceStartMs, volume: track.muted ? 0 : 1 }
          : {}),
        layout: {
          scale: clip.transform?.scale ?? 1,
          x: clip.transform?.x ?? 0,
          y: clip.transform?.y ?? 0,
        },
      });
      mediaEndMs = timing.startMs + timing.durationMs;
    }

    if (mediaClips.length > 0) {
      tracks.push({ kind: 'media', clips: mediaClips });
    }

    if (textClips.length > 0) {
      tracks.push({ kind: 'text', clips: textClips });
    }
  }

  if (tracks.length === 0) {
    throw new CapcutExportError('Dự án chưa có clip nào để xuất.');
  }

  return {
    name: toCapcutProjectName(project.name, project.id),
    canvas: project.timeline.canvas ?? defaultCanvas,
    fps: capcutFps,
    assets: [...usedAssets.values()],
    tracks,
  };
}
