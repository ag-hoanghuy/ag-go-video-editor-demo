export interface EditorLayout {
  libraryWidth: number;
  isLibraryCollapsed: boolean;
  timelineHeight: number;
}

export interface SizeRange {
  minimum: number;
  maximum: number;
}

export const defaultEditorLayout: EditorLayout = {
  libraryWidth: 330,
  isLibraryCollapsed: false,
  timelineHeight: 380,
};

export const libraryWidthRange: SizeRange = { minimum: 240, maximum: 560 };
export const timelineHeightRange: SizeRange = { minimum: 200, maximum: 640 };

export function clampSize(value: number, range: SizeRange): number {
  return Math.round(Math.min(range.maximum, Math.max(range.minimum, value)));
}

function readNumber(value: unknown, range: SizeRange, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clampSize(value, range) : fallback;
}

// Dữ liệu trong localStorage có thể cũ hoặc bị sửa tay nên chỉ nhận giá trị hợp lệ, còn lại dùng mặc định.
export function parseEditorLayout(serialized: string | null): EditorLayout {
  if (!serialized) {
    return defaultEditorLayout;
  }

  let value: unknown;

  try {
    value = JSON.parse(serialized);
  } catch {
    return defaultEditorLayout;
  }

  if (typeof value !== 'object' || value === null) {
    return defaultEditorLayout;
  }

  const stored = value as Record<string, unknown>;

  return {
    libraryWidth: readNumber(
      stored.libraryWidth,
      libraryWidthRange,
      defaultEditorLayout.libraryWidth,
    ),
    isLibraryCollapsed: stored.isLibraryCollapsed === true,
    timelineHeight: readNumber(
      stored.timelineHeight,
      timelineHeightRange,
      defaultEditorLayout.timelineHeight,
    ),
  };
}
