import { useEffect, useMemo, useRef } from 'react';
import type { LocalMediaItem } from '../lib/local-media';
import {
  getClipTransform,
  getLayerTransformStyle,
  getOverlayLayersAt,
  getOverlayVideoSpans,
  getTextFontSize,
} from '../lib/timeline-layers';
import { TimelineMediaSync, type SyncedMediaElement } from '../lib/timeline-media-sync';
import type { TimelineTrack } from '../lib/timeline-tracks';

interface TimelineLayersProps {
  tracks: readonly TimelineTrack[];
  mediaItems: readonly LocalMediaItem[];
  timelineTime: number;
  isPlaying: boolean;
  frame: { width: number; height: number };
}

// Lớp phủ (video/ảnh ở track trên) và chữ, vẽ chồng lên video track chính theo thứ tự track.
export function TimelineLayers({
  tracks,
  mediaItems,
  timelineTime,
  isPlaying,
  frame,
}: TimelineLayersProps) {
  const mediaById = useMemo(
    () => new Map(mediaItems.map((media) => [media.id, media])),
    [mediaItems],
  );
  const layers = getOverlayLayersAt(tracks, timelineTime);
  const videoSpans = getOverlayVideoSpans(tracks, timelineTime);
  const visibleIds = new Set(layers.map((layer) => layer.clip.id));
  const videoElementsRef = useRef(new Map<string, HTMLVideoElement>());
  const syncRef = useRef<TimelineMediaSync | null>(null);
  const latestRef = useRef({ spans: videoSpans, time: timelineTime, isPlaying });

  useEffect(() => {
    syncRef.current = new TimelineMediaSync(
      (spanId): SyncedMediaElement | null => videoElementsRef.current.get(spanId) ?? null,
    );
  }, []);

  useEffect(() => {
    latestRef.current = { spans: videoSpans, time: timelineTime, isPlaying };
    syncRef.current?.update({ ...latestRef.current, now: performance.now() });
  });

  // Timeline đứng yên thì React không render lại; vòng lặp riêng để phát hiện video chính đang chờ dữ liệu.
  useEffect(() => {
    if (!isPlaying) {
      return;
    }

    let frameId = requestAnimationFrame(function tick() {
      syncRef.current?.update({ ...latestRef.current, now: performance.now() });
      frameId = requestAnimationFrame(tick);
    });

    return () => cancelAnimationFrame(frameId);
  }, [isPlaying]);

  const attachVideo = (clipId: string) => (element: HTMLVideoElement | null) => {
    if (element) {
      videoElementsRef.current.set(clipId, element);
    } else {
      videoElementsRef.current.delete(clipId);
    }
  };

  return (
    <div className="timeline-layers" aria-hidden="true">
      {videoSpans.map((span) => {
        const media = mediaById.get(span.mediaId);
        const layer = layers.find((item) => item.clip.id === span.id);
        const clip =
          layer?.clip ?? tracks.flatMap((track) => track.clips).find((item) => item.id === span.id);

        return media && clip ? (
          <video
            key={span.id}
            ref={attachVideo(span.id)}
            className="timeline-layer-media"
            src={media.objectUrl}
            preload="auto"
            playsInline
            muted
            style={{
              transform: getLayerTransformStyle(getClipTransform(clip), frame),
              zIndex: layer?.trackIndex ?? 0,
              visibility: visibleIds.has(span.id) ? 'visible' : 'hidden',
            }}
          />
        ) : null;
      })}
      {layers.map(({ clip, trackIndex }) => {
        const transform = getClipTransform(clip);

        if (clip.kind === 'image') {
          const media = mediaById.get(clip.mediaId);

          return media ? (
            // eslint-disable-next-line @next/next/no-img-element -- ảnh từ blob/R2, next/image không tối ưu được.
            <img
              key={clip.id}
              className="timeline-layer-media"
              src={media.objectUrl}
              alt=""
              style={{ transform: getLayerTransformStyle(transform, frame), zIndex: trackIndex }}
            />
          ) : null;
        }

        if (clip.kind === 'text' && clip.text) {
          return (
            <div
              key={clip.id}
              className="timeline-layer-text"
              style={{
                left: `${50 + transform.x * 50}%`,
                top: `${50 - transform.y * 50}%`,
                zIndex: trackIndex,
                color: clip.text.color,
                fontSize: getTextFontSize(clip.text.size, frame.height),
                fontWeight: clip.text.bold ? 700 : 400,
              }}
            >
              {clip.text.content}
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
