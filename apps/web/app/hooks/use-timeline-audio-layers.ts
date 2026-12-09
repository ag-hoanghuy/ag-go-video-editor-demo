import { useEffect, useMemo, useRef } from 'react';
import type { LocalMediaItem } from '../lib/local-media';
import {
  getBackgroundAudioSpans,
  TimelineAudioMixer,
  type TimelineAudioMixerState,
} from '../lib/timeline-audio';
import type { TimelinePlaybackSegment, TimelineTrack } from '../lib/timeline-tracks';

interface UseTimelineAudioLayersOptions {
  tracks: readonly TimelineTrack[];
  segments: readonly TimelinePlaybackSegment[];
  mediaItems: readonly LocalMediaItem[];
  isPlaying: boolean;
  timelineTime: number;
}

function createAudioElement(): HTMLAudioElement {
  return document.createElement('audio');
}

// Phát tiếng của các clip bị lớp trên che hình; clip đang hiện tự phát tiếng bằng thẻ video của nó.
export function useTimelineAudioLayers({
  tracks,
  segments,
  mediaItems,
  isPlaying,
  timelineTime,
}: UseTimelineAudioLayersOptions): void {
  const spans = useMemo(() => getBackgroundAudioSpans(tracks, segments), [tracks, segments]);
  const mediaUrls = useMemo(
    () => new Map(mediaItems.map((media) => [media.id, media.objectUrl])),
    [mediaItems],
  );
  const latestStateRef = useRef<Omit<TimelineAudioMixerState, 'now'> | null>(null);
  const mixerRef = useRef<TimelineAudioMixer | null>(null);

  useEffect(() => {
    const mixer = new TimelineAudioMixer(createAudioElement);
    mixerRef.current = mixer;

    return () => {
      mixer.dispose();
      mixerRef.current = null;
    };
  }, []);

  useEffect(() => {
    latestStateRef.current = { spans, mediaUrls, time: timelineTime, isPlaying };
    mixerRef.current?.update({ ...latestStateRef.current, now: performance.now() });
  }, [isPlaying, mediaUrls, spans, timelineTime]);

  // Timeline đứng yên thì React không render lại; vòng lặp riêng giúp phát hiện hình đang chờ dữ liệu.
  useEffect(() => {
    if (!isPlaying) {
      return;
    }

    let frame = requestAnimationFrame(function tick() {
      const state = latestStateRef.current;

      if (state) {
        mixerRef.current?.update({ ...state, now: performance.now() });
      }

      frame = requestAnimationFrame(tick);
    });

    return () => cancelAnimationFrame(frame);
  }, [isPlaying]);
}
