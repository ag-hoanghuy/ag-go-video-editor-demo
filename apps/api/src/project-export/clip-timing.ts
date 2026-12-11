import type { ProjectTimelineClip } from '@ag-go-video-editor/shared';

const minimumClipSpeed = 0.1;
const maximumClipSpeed = 10;

// Tốc độ chỉ áp cho video/nhạc; thiếu là 1, kẹp 0,1..10 như web.
export function getClipSpeed(clip: Pick<ProjectTimelineClip, 'kind' | 'speed'>): number {
  if (clip.kind !== 'video' && clip.kind !== 'audio') {
    return 1;
  }

  const speed = clip.speed ?? 1;
  return Number.isFinite(speed) ? Math.min(maximumClipSpeed, Math.max(minimumClipSpeed, speed)) : 1;
}

// Độ dài trên timeline (giây): đoạn nguồn trimStart..trimEnd chia cho tốc độ.
export function getClipTimelineDuration(
  clip: Pick<ProjectTimelineClip, 'kind' | 'speed' | 'trimStart' | 'trimEnd'>,
): number {
  return Math.max(0, clip.trimEnd - clip.trimStart) / getClipSpeed(clip);
}
