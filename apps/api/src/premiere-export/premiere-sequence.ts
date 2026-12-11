import type {
  ProjectCanvas,
  ProjectClipTransform,
  ProjectTextStyle,
  ProjectTimeline,
  ProjectTimelineClip,
} from '@ag-go-video-editor/shared';
import type { AssetEntity } from '../assets/entities/asset.entity';
import type { MediaAudioInfo } from '../ffmpeg/ffmpeg.service';
import { getClipAudioSettings } from '../project-export/clip-audio';
import { getClipSpeed, getClipTimelineDuration } from '../project-export/clip-timing';
import { toExportMediaFile, toExportProjectName } from '../project-export/export-names';

export class PremiereExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PremiereExportError';
  }
}

export type PremiereSourceAsset = Pick<
  AssetEntity,
  'id' | 'kind' | 'filename' | 'width' | 'height' | 'durationSeconds'
>;

export interface PremiereMedia {
  assetId: string;
  file: string;
  kind: 'video' | 'image' | 'audio';
  // Tệp âm thanh không có kích thước: ghi 0 và không khai báo phần hình.
  width: number;
  height: number;
  durationFrames: number;
  audio: MediaAudioInfo | null;
}

// Âm lượng tuyến tính 0..1 và độ dài fade (khung hình) của tiếng clip.
export interface PremiereAudioLevels {
  volume: number;
  fadeInFrames: number;
  fadeOutFrames: number;
}

export interface PremiereMediaItem {
  type: 'media';
  assetId: string;
  startFrame: number;
  endFrame: number;
  // Khung bắt đầu trong nguồn (chưa chia tốc độ).
  inFrame: number;
  // Tốc độ khác 1 của clip video/nhạc; đoạn nguồn dài (endFrame - startFrame) × speed.
  speed?: number;
  transform: ProjectClipTransform;
  audio: PremiereAudioLevels;
}

export interface PremiereTextItem {
  type: 'text';
  startFrame: number;
  endFrame: number;
  text: ProjectTextStyle;
  transform: ProjectClipTransform;
}

export interface PremiereTrack {
  // 'audio': track nhạc của dự án, thành track Audio riêng trong Premiere.
  kind: 'video' | 'audio';
  muted: boolean;
  items: Array<PremiereMediaItem | PremiereTextItem>;
}

export interface PremiereSequence {
  // Tên hiển thị trong Premiere giữ nguyên tiếng Việt; packageName là tên thư mục/tệp ASCII.
  name: string;
  packageName: string;
  canvas: ProjectCanvas;
  // Màu nền dự án '#RRGGBB'; không có nghĩa là nền đen mặc định.
  background?: string;
  fps: number;
  media: PremiereMedia[];
  tracks: PremiereTrack[];
}

interface PremiereSourceProject {
  id: string;
  name: string;
  timeline: ProjectTimeline;
}

export const premiereFps = 30;
const defaultCanvas: ProjectCanvas = { width: 1920, height: 1080 };
// Ảnh không có thời lượng gốc; khai báo dài như CapCut (3 giờ) để clip ảnh dài bao nhiêu cũng nằm trong nguồn.
const imageDurationFrames = 3 * 60 * 60 * premiereFps;
const identityTransform: ProjectClipTransform = { scale: 1, x: 0, y: 0 };
// Tệp âm thanh đã được kiểm có tiếng lúc tải lên; ffprobe lúc xuất lỗi thì vẫn khai báo stereo 48 kHz.
const fallbackAudioInfo: MediaAudioInfo = { channels: 2, sampleRate: 48000 };

const toFrames = (seconds: number): number => Math.round(seconds * premiereFps);

function toPremiereMedia(asset: PremiereSourceAsset, audio: MediaAudioInfo | null): PremiereMedia {
  if (asset.kind === 'audio') {
    if (!asset.durationSeconds) {
      throw new PremiereExportError(`Tệp "${asset.filename}" chưa có thông tin thời lượng.`);
    }

    return {
      assetId: asset.id,
      file: toExportMediaFile(asset),
      kind: 'audio',
      width: 0,
      height: 0,
      durationFrames: Math.floor(asset.durationSeconds * premiereFps),
      audio: audio ?? fallbackAudioInfo,
    };
  }

  if (!asset.width || !asset.height || (asset.kind === 'video' && !asset.durationSeconds)) {
    throw new PremiereExportError(
      `Tệp "${asset.filename}" chưa có đủ thông tin kích thước/thời lượng.`,
    );
  }

  return {
    assetId: asset.id,
    file: toExportMediaFile(asset),
    kind: asset.kind,
    width: asset.width,
    height: asset.height,
    durationFrames:
      asset.kind === 'video'
        ? Math.floor((asset.durationSeconds ?? 0) * premiereFps)
        : imageDurationFrames,
    audio: asset.kind === 'video' ? audio : null,
  };
}

interface FrameRange {
  startFrame: number;
  endFrame: number;
  inFrame: number;
}

/*
 * Làm tròn khung hình có thể khiến hai clip liền nhau chồng 1 khung; dời clip sau tới cuối clip trước
 * (phần nguồn bị bỏ đi bằng khoảng dời × tốc độ). Đoạn nguồn không được vượt quá độ dài tệp.
 */
function toFrameRange(
  clip: ProjectTimelineClip,
  previousEndFrame: number,
  sourceFrames: number | null,
): FrameRange | null {
  const speed = getClipSpeed(clip);
  const rawStartFrame = toFrames(clip.start);
  const startFrame = Math.max(rawStartFrame, previousEndFrame);
  const inFrame = toFrames(clip.trimStart) + Math.round((startFrame - rawStartFrame) * speed);
  let endFrame = toFrames(clip.start + getClipTimelineDuration(clip));

  if (sourceFrames !== null) {
    endFrame = Math.min(endFrame, startFrame + Math.floor((sourceFrames - inFrame) / speed));
  }

  return endFrame > startFrame ? { startFrame, endFrame, inFrame } : null;
}

export function toPremiereSequence(
  project: PremiereSourceProject,
  assets: ReadonlyMap<string, PremiereSourceAsset>,
  audioByAssetId: ReadonlyMap<string, MediaAudioInfo | null>,
): PremiereSequence {
  const media = new Map<string, PremiereMedia>();
  const useMedia = (assetId: string | undefined): PremiereMedia => {
    const source = assetId ? assets.get(assetId) : undefined;

    if (!source) {
      throw new PremiereExportError(
        'Dự án dùng tệp đã bị xóa khỏi thư viện. Gỡ clip đó rồi xuất lại.',
      );
    }

    const item =
      media.get(source.id) ?? toPremiereMedia(source, audioByAssetId.get(source.id) ?? null);
    media.set(source.id, item);
    return item;
  };

  /*
   * Mỗi track hình của dự án thành một track video Premiere theo đúng thứ tự lớp (track đầu nằm dưới
   * cùng); mỗi track nhạc thành một track Audio riêng.
   */
  const tracks = project.timeline.tracks.map((track): PremiereTrack => {
    const items: PremiereTrack['items'] = [];
    let previousEndFrame = 0;

    for (const clip of [...track.clips].sort((left, right) => left.start - right.start)) {
      const transform = clip.transform ?? identityTransform;

      if (clip.kind === 'text') {
        const range = clip.text?.content.trim() ? toFrameRange(clip, previousEndFrame, null) : null;

        if (range && clip.text) {
          items.push({
            type: 'text',
            startFrame: range.startFrame,
            endFrame: range.endFrame,
            text: clip.text,
            transform,
          });
          previousEndFrame = range.endFrame;
        }

        continue;
      }

      const item = useMedia(clip.assetId);
      const range = toFrameRange(
        clip,
        previousEndFrame,
        item.kind === 'image' ? null : item.durationFrames,
      );

      if (range) {
        const length = range.endFrame - range.startFrame;
        const { volume, fadeIn, fadeOut } = getClipAudioSettings(clip, length / premiereFps);
        const speed = getClipSpeed(clip);

        items.push({
          type: 'media',
          assetId: item.assetId,
          ...range,
          inFrame: item.kind === 'image' ? 0 : range.inFrame,
          ...(speed !== 1 ? { speed } : {}),
          transform,
          audio: { volume, fadeInFrames: toFrames(fadeIn), fadeOutFrames: toFrames(fadeOut) },
        });
        previousEndFrame = range.endFrame;
      }
    }

    return { kind: track.kind === 'audio' ? 'audio' : 'video', muted: track.muted, items };
  });

  if (tracks.every((track) => track.items.length === 0)) {
    throw new PremiereExportError('Dự án chưa có clip nào để xuất.');
  }

  return {
    name: project.name,
    packageName: toExportProjectName(project.name, project.id),
    canvas: project.timeline.canvas ?? defaultCanvas,
    ...(project.timeline.background ? { background: project.timeline.background } : {}),
    fps: premiereFps,
    media: [...media.values()],
    tracks: tracks.filter((track) => track.items.length > 0),
  };
}
