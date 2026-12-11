import type { ProjectCanvas, ProjectRenderResolution } from '@ag-go-video-editor/shared';

export interface CanvasPreset extends ProjectCanvas {
  id: string;
  description: string;
  orientation: 'landscape' | 'portrait';
}

// Xếp theo nhóm ngang rồi dọc như menu tỉ lệ của CapCut; 4:5 giữ lại cho dự án đã chọn từ trước.
export const canvasPresets: CanvasPreset[] = [
  {
    id: '16:9',
    description: 'YouTube, màn hình ngang',
    orientation: 'landscape',
    width: 1920,
    height: 1080,
  },
  {
    id: '4:3',
    description: 'Thuyết trình, TV',
    orientation: 'landscape',
    width: 1440,
    height: 1080,
  },
  { id: '2:1', description: 'Màn hình rộng', orientation: 'landscape', width: 1920, height: 960 },
  {
    id: '9:16',
    description: 'TikTok, Reels, Shorts',
    orientation: 'portrait',
    width: 1080,
    height: 1920,
  },
  {
    id: '1:1',
    description: 'Bài đăng Instagram',
    orientation: 'portrait',
    width: 1080,
    height: 1080,
  },
  { id: '3:4', description: 'Ảnh dọc', orientation: 'portrait', width: 1080, height: 1440 },
  {
    id: '4:5',
    description: 'Bài đăng dọc Instagram, Facebook',
    orientation: 'portrait',
    width: 1080,
    height: 1350,
  },
];

export const defaultProjectCanvas: ProjectCanvas = { width: 1920, height: 1080 };
// Nền đen như trước khi có màu nền; dự án nền đen không lưu trường background.
export const defaultCanvasBackground = '#000000';
export const canvasBackgroundPresets = [
  '#000000',
  '#FFFFFF',
  '#808080',
  '#1677FF',
  '#E53935',
  '#FDD835',
];

export function findCanvasPreset(canvas: ProjectCanvas): CanvasPreset | null {
  return (
    canvasPresets.find(
      (preset) => preset.width === canvas.width && preset.height === canvas.height,
    ) ?? null
  );
}

// Khung gốc lấy đúng kích thước của clip đầu tiên trên track chính; chưa có clip hoặc kích thước thì không có.
export function getOriginalCanvas(
  media: { width: number | null; height: number | null } | null,
): ProjectCanvas | null {
  if (!media?.width || !media.height) {
    return null;
  }

  return { width: Math.round(media.width), height: Math.round(media.height) };
}

export function isSameCanvas(left: ProjectCanvas | null, right: ProjectCanvas): boolean {
  return left !== null && left.width === right.width && left.height === right.height;
}

export interface RenderOutputOption extends ProjectCanvas {
  resolution: ProjectRenderResolution;
  label: string;
}

const renderResolutions: ProjectRenderResolution[] = [1080, 720];

/*
 * Kích thước video xuất theo từng lựa chọn, cùng quy tắc với máy chủ (scaleRenderCanvas): thu cạnh ngắn
 * về tối đa resolution, không phóng to, làm tròn số chẵn. Khung nhỏ cho ra cùng kích thước thì gộp lại.
 */
export function getRenderOutputOptions(canvas: ProjectCanvas): RenderOutputOption[] {
  const options = renderResolutions.map((resolution) => {
    const factor = Math.min(1, resolution / Math.min(canvas.width, canvas.height));
    const toEven = (value: number) => Math.max(2, Math.round((value * factor) / 2) * 2);
    const width = toEven(canvas.width);
    const height = toEven(canvas.height);

    return { resolution, label: `${Math.min(width, height)}p`, width, height };
  });

  return options.filter(
    (option, index) => options.findIndex((other) => isSameCanvas(other, option)) === index,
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
