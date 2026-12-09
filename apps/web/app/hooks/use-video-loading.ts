import { useEffect, useState, type RefObject } from 'react';

const videoStateEvents = [
  'loadstart',
  'loadeddata',
  'waiting',
  'seeking',
  'seeked',
  'canplay',
  'playing',
  'pause',
  'emptied',
  'error',
] as const;

function isVideoWaitingForData(video: HTMLVideoElement): boolean {
  if (!video.currentSrc || video.error) {
    return false;
  }

  return (
    video.seeking ||
    video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
    (!video.paused && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA)
  );
}

// Chỉ báo đang tải khi chờ lâu hơn delayMs để không nhấp nháy với những lần tua nhanh.
export function useVideoLoading(
  videoRef: RefObject<HTMLVideoElement | null>,
  isEnabled: boolean,
  delayMs: number,
): boolean {
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const video = videoRef.current;

    if (!video || !isEnabled) {
      return;
    }

    let delayTimer: ReturnType<typeof setTimeout> | null = null;

    const update = () => {
      if (delayTimer !== null) {
        clearTimeout(delayTimer);
        delayTimer = null;
      }

      if (isVideoWaitingForData(video)) {
        delayTimer = setTimeout(() => setIsLoading(true), delayMs);
      } else {
        setIsLoading(false);
      }
    };
    const initialCheck = setTimeout(update, 0);

    for (const eventName of videoStateEvents) {
      video.addEventListener(eventName, update);
    }

    return () => {
      clearTimeout(initialCheck);

      if (delayTimer !== null) {
        clearTimeout(delayTimer);
      }

      for (const eventName of videoStateEvents) {
        video.removeEventListener(eventName, update);
      }
    };
  }, [delayMs, isEnabled, videoRef]);

  return isEnabled && isLoading;
}
