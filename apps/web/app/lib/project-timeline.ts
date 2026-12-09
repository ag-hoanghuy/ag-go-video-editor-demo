import type { ProjectTimeline } from '@ag-go-video-editor/shared';
import type { LocalMediaItem } from './local-media';
import { createTimelineTracks, mainTimelineTrackId, type TimelineTrack } from './timeline-tracks';

// Media vừa nhập dùng id tạm trên máy; dự án phải lưu assetId trên máy chủ để mở lại được.
export function toProjectTimeline(
  tracks: readonly TimelineTrack[],
  mediaItems: readonly LocalMediaItem[],
): ProjectTimeline | null {
  const assetIds = new Map(mediaItems.map((media) => [media.id, media.assetId]));
  let isWaitingForUpload = false;

  const timeline: ProjectTimeline = {
    tracks: tracks.map((track) => ({
      id: track.id,
      muted: track.muted,
      clips: track.clips.map((clip) => {
        // Không có trong thư viện nghĩa là clip mở từ dự án đã lưu: mediaId chính là assetId.
        const assetId = assetIds.has(clip.mediaId) ? assetIds.get(clip.mediaId) : clip.mediaId;

        if (!assetId) {
          isWaitingForUpload = true;
        }

        return {
          id: clip.id,
          assetId: assetId ?? '',
          kind: clip.kind,
          start: clip.start,
          trimStart: clip.trimStart,
          trimEnd: clip.trimEnd,
        };
      }),
    })),
  };

  return isWaitingForUpload ? null : timeline;
}

// Media từ máy chủ có id trùng assetId nên clip mở lại tham chiếu thẳng tới mục trong thư viện.
export function fromProjectTimeline(timeline: ProjectTimeline): TimelineTrack[] {
  const tracks = timeline.tracks.map((track) => ({
    id: track.id,
    muted: track.muted,
    clips: track.clips.map((clip) => ({
      id: clip.id,
      mediaId: clip.assetId,
      kind: clip.kind,
      start: clip.start,
      trimStart: clip.trimStart,
      trimEnd: clip.trimEnd,
    })),
  }));

  return tracks[0]?.id === mainTimelineTrackId ? tracks : createTimelineTracks();
}

export function getProjectSaveKey(name: string, timeline: ProjectTimeline): string {
  return JSON.stringify({ name, timeline });
}
