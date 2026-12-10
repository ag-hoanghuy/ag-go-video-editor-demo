const zoomStorageKeyPrefix = 'ag-video-editor:timeline-zoom:';

export function parseTimelineZoom(serialized: string | null): number | null {
  const value = serialized === null ? Number.NaN : Number(serialized);
  return Number.isFinite(value) && value > 0 ? value : null;
}

// Mức zoom nhớ theo từng dự án trên trình duyệt này; bị chặn localStorage thì chỉ không nhớ.
export function readTimelineZoom(projectId: string): number | null {
  try {
    return parseTimelineZoom(window.localStorage.getItem(`${zoomStorageKeyPrefix}${projectId}`));
  } catch {
    return null;
  }
}

export function writeTimelineZoom(projectId: string, pixelsPerSecond: number): void {
  try {
    window.localStorage.setItem(`${zoomStorageKeyPrefix}${projectId}`, String(pixelsPerSecond));
  } catch {
    // Không lưu được thì lần mở sau timeline về vừa khung.
  }
}
