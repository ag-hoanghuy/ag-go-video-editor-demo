import type { ProjectCanvas } from '@ag-go-video-editor/shared';

export interface CanvasPreset extends ProjectCanvas {
  id: string;
  label: string;
}

export const canvasPresets: CanvasPreset[] = [
  { id: '16:9', label: '16:9 ngang', width: 1920, height: 1080 },
  { id: '9:16', label: '9:16 dọc', width: 1080, height: 1920 },
  { id: '1:1', label: '1:1 vuông', width: 1080, height: 1080 },
  { id: '4:5', label: '4:5 dọc', width: 1080, height: 1350 },
];

export const defaultProjectCanvas: ProjectCanvas = { width: 1920, height: 1080 };

export function findCanvasPreset(canvas: ProjectCanvas): CanvasPreset | null {
  return (
    canvasPresets.find(
      (preset) => preset.width === canvas.width && preset.height === canvas.height,
    ) ?? null
  );
}

// Khung có tỉ lệ cố định, co vừa khít trong vùng xem trước.
export function fitCanvasInto(
  canvas: ProjectCanvas,
  availableWidth: number,
  availableHeight: number,
): { width: number; height: number } {
  if (availableWidth <= 0 || availableHeight <= 0) {
    return { width: 0, height: 0 };
  }

  const scale = Math.min(availableWidth / canvas.width, availableHeight / canvas.height);
  return { width: canvas.width * scale, height: canvas.height * scale };
}
