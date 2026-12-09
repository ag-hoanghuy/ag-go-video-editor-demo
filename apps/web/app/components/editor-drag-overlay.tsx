import { formatMediaDuration, type LocalMediaItem } from '../lib/local-media';
import { getTimelineClipDuration, type TimelineClip } from '../lib/timeline';
import type { EditorDragData } from '../lib/editor-dnd';

interface EditorDragOverlayProps {
  dragData: EditorDragData | null;
  mediaItems: LocalMediaItem[];
  timelineClips: TimelineClip[];
}

function OverlayThumbnail({ media }: { media: LocalMediaItem | null }) {
  return (
    <span
      className={`drag-overlay-thumbnail${media ? '' : ' drag-overlay-thumbnail-text'}`}
      style={media?.thumbnailUrl ? { backgroundImage: `url(${media.thumbnailUrl})` } : undefined}
      aria-hidden="true"
    >
      {media ? null : 'T'}
    </span>
  );
}

export function EditorDragOverlay({ dragData, mediaItems, timelineClips }: EditorDragOverlayProps) {
  if (!dragData) {
    return null;
  }

  const timelineClip =
    dragData.type === 'timeline-clip'
      ? timelineClips.find((clip) => clip.id === dragData.clipId)
      : null;
  const mediaId = dragData.type === 'media' ? dragData.mediaId : timelineClip?.mediaId;
  const media = mediaItems.find((item) => item.id === mediaId) ?? null;
  const name = media?.name ?? timelineClip?.text?.content;

  if (name === undefined) {
    return null;
  }

  const duration = timelineClip ? getTimelineClipDuration(timelineClip) : (media?.duration ?? null);

  return (
    <div className={`editor-drag-overlay editor-drag-overlay-${dragData.type}`}>
      <OverlayThumbnail media={media} />
      <span className="drag-overlay-copy">
        <strong>{name}</strong>
        <span>{formatMediaDuration(duration)}</span>
      </span>
    </div>
  );
}
