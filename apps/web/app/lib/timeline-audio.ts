import type { TimelineClip } from './timeline';

// Fade dài nhất cho phép trên bảng thuộc tính; máy chủ cũng kiểm giới hạn này.
export const maximumClipFadeSeconds = 10;

export interface TimelineAudioSettings {
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

type AudioRange = Pick<TimelineClip, 'trimStart' | 'trimEnd' | 'volume' | 'fadeIn' | 'fadeOut'>;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

// Fade không dài quá nửa clip: clip bị cắt ngắn sau khi đặt fade vẫn còn đoạn nghe đủ to.
export function getMaximumClipFade(clip: Pick<TimelineClip, 'trimStart' | 'trimEnd'>): number {
  return Math.min(maximumClipFadeSeconds, Math.max(0, clip.trimEnd - clip.trimStart) / 2);
}

export function getClipAudioSettings(clip: AudioRange): TimelineAudioSettings {
  const maximumFade = getMaximumClipFade(clip);

  return {
    volume: clamp(clip.volume ?? 1, 0, 1),
    fadeIn: clamp(clip.fadeIn ?? 0, 0, maximumFade),
    fadeOut: clamp(clip.fadeOut ?? 0, 0, maximumFade),
  };
}

// Mức tiếng 0..1 tại một thời điểm của nguồn: âm lượng nhân với đoạn tăng/giảm tuyến tính của fade.
export function getClipAudioGain(clip: AudioRange, sourceTime: number): number {
  const { volume, fadeIn, fadeOut } = getClipAudioSettings(clip);
  const duration = Math.max(0, clip.trimEnd - clip.trimStart);
  const offset = clamp(sourceTime - clip.trimStart, 0, duration);
  let gain = volume;

  if (fadeIn > 0 && offset < fadeIn) {
    gain *= offset / fadeIn;
  }

  if (fadeOut > 0 && duration - offset < fadeOut) {
    gain *= (duration - offset) / fadeOut;
  }

  return clamp(gain, 0, 1);
}

// Clip có chỉnh tiếng khác mặc định: dùng để cảnh báo khi xuất sang ứng dụng chưa hỗ trợ.
export function hasCustomClipAudio(clip: Pick<TimelineClip, 'volume' | 'fadeIn' | 'fadeOut'>) {
  return (clip.volume ?? 1) < 1 || (clip.fadeIn ?? 0) > 0 || (clip.fadeOut ?? 0) > 0;
}
