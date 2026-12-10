import type {
  ProjectCanvas,
  ProjectClipTransform,
  ProjectTextStyle,
  ProjectTimeline,
  ProjectTimelineClip,
} from '@ag-go-video-editor/shared';
import type { AssetEntity } from '../assets/entities/asset.entity';

export class RenderPlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RenderPlanError';
  }
}

export type RenderSourceAsset = Pick<AssetEntity, 'id' | 'kind'>;

// Âm lượng 0..1 và fade (giây, tối đa nửa độ dài clip) của clip có tiếng.
export interface RenderAudioSettings {
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

export interface RenderMediaLayer {
  type: 'media';
  assetId: string;
  kind: 'video' | 'image';
  start: number;
  duration: number;
  sourceStart: number;
  transform: ProjectClipTransform;
  audio: RenderAudioSettings;
}

export interface RenderAudioLayer {
  type: 'audio';
  assetId: string;
  start: number;
  duration: number;
  sourceStart: number;
  audio: RenderAudioSettings;
}

export interface RenderTextLayer {
  type: 'text';
  start: number;
  duration: number;
  text: ProjectTextStyle;
  transform: ProjectClipTransform;
}

export interface RenderTrack {
  muted: boolean;
  layers: Array<RenderMediaLayer | RenderTextLayer | RenderAudioLayer>;
}

export interface RenderPlan {
  canvas: ProjectCanvas;
  fps: number;
  durationSeconds: number;
  assetIds: string[];
  // Track đầu nằm dưới cùng, giống thứ tự lớp trên web.
  tracks: RenderTrack[];
}

export const renderFps = 30;
const defaultCanvas: ProjectCanvas = { width: 1920, height: 1080 };
const identityTransform: ProjectClipTransform = { scale: 1, x: 0, y: 0 };
// Clip ngắn hơn một khung hình không hiện được nên bỏ qua.
const minimumLayerDuration = 1 / renderFps;

// Web đã giới hạn khi chỉnh; kẹp lại vì clip có thể bị cắt ngắn sau khi đặt fade.
function toAudioSettings(clip: ProjectTimelineClip, duration: number): RenderAudioSettings {
  const clampFade = (value: number | undefined) => Math.min(Math.max(0, value ?? 0), duration / 2);

  return {
    volume: Math.min(Math.max(0, clip.volume ?? 1), 1),
    fadeIn: clampFade(clip.fadeIn),
    fadeOut: clampFade(clip.fadeOut),
  };
}

/*
 * Thu khung về cạnh ngắn tối đa maxShortSide (không phóng to), làm tròn số chẵn cho yuv420p.
 * Vị trí, cỡ lớp và cỡ chữ đều tính theo khung nên tự co theo.
 */
export function scaleRenderCanvas(canvas: ProjectCanvas, maxShortSide: number): ProjectCanvas {
  const factor = Math.min(1, maxShortSide / Math.min(canvas.width, canvas.height));
  const toEven = (value: number) => Math.max(2, Math.round((value * factor) / 2) * 2);

  return { width: toEven(canvas.width), height: toEven(canvas.height) };
}

export function toRenderPlan(
  timeline: ProjectTimeline,
  assets: ReadonlyMap<string, RenderSourceAsset>,
  maxShortSide: number,
): RenderPlan {
  const assetIds = new Set<string>();
  const tracks = timeline.tracks.map((track): RenderTrack => {
    const layers: RenderTrack['layers'] = [];

    for (const clip of [...track.clips].sort((left, right) => left.start - right.start)) {
      const duration = clip.trimEnd - clip.trimStart;
      const transform = clip.transform ?? identityTransform;

      if (duration < minimumLayerDuration) {
        continue;
      }

      if (clip.kind === 'text') {
        if (clip.text?.content.trim()) {
          layers.push({ type: 'text', start: clip.start, duration, text: clip.text, transform });
        }

        continue;
      }

      const asset = clip.assetId ? assets.get(clip.assetId) : undefined;

      if (!asset) {
        throw new RenderPlanError(
          'Dự án dùng tệp đã bị xóa khỏi thư viện. Gỡ clip đó rồi xuất lại.',
        );
      }

      assetIds.add(asset.id);
      const audio = toAudioSettings(clip, duration);

      if (asset.kind === 'audio') {
        layers.push({
          type: 'audio',
          assetId: asset.id,
          start: clip.start,
          duration,
          sourceStart: clip.trimStart,
          audio,
        });
        continue;
      }

      layers.push({
        type: 'media',
        assetId: asset.id,
        kind: asset.kind,
        start: clip.start,
        duration,
        sourceStart: asset.kind === 'video' ? clip.trimStart : 0,
        transform,
        audio,
      });
    }

    return { muted: track.muted, layers };
  });
  const durationSeconds = Math.max(
    0,
    ...tracks.flatMap((track) => track.layers.map((layer) => layer.start + layer.duration)),
  );

  if (durationSeconds === 0) {
    throw new RenderPlanError('Dự án chưa có clip nào để xuất.');
  }

  return {
    canvas: scaleRenderCanvas(timeline.canvas ?? defaultCanvas, maxShortSide),
    fps: renderFps,
    durationSeconds,
    assetIds: [...assetIds],
    tracks: tracks.filter((track) => track.layers.length > 0),
  };
}
