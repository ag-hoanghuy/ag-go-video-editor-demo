import type { ProjectTimelineClip } from '@ag-go-video-editor/shared';

// Âm lượng 0..1 và fade (giây) của clip có tiếng, dùng chung cho xuất MP4, CapCut và Premiere.
export interface ClipAudioSettings {
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

/*
 * Web đã giới hạn khi chỉnh; kẹp lại vì clip có thể bị cắt ngắn sau khi đặt fade: fade không quá nửa
 * độ dài clip để hai fade không chồng nhau.
 */
export function getClipAudioSettings(
  clip: Pick<ProjectTimelineClip, 'volume' | 'fadeIn' | 'fadeOut'>,
  durationSeconds: number,
): ClipAudioSettings {
  const clampFade = (value: number | undefined) =>
    Math.min(Math.max(0, value ?? 0), Math.max(0, durationSeconds) / 2);

  return {
    volume: Math.min(Math.max(0, clip.volume ?? 1), 1),
    fadeIn: clampFade(clip.fadeIn),
    fadeOut: clampFade(clip.fadeOut),
  };
}
