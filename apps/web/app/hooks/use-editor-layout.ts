import { useSyncExternalStore } from 'react';
import {
  clampSize,
  defaultEditorLayout,
  libraryWidthRange,
  parseEditorLayout,
  timelineHeightRange,
  type EditorLayout,
} from '../lib/editor-layout';

const layoutStorageKey = 'ag-video-editor:layout';
const listeners = new Set<() => void>();
// Trình duyệt chặn localStorage thì vẫn giữ kích thước trong phiên bằng bản trong bộ nhớ.
let memorySerialized: string | null = null;
let cachedSerialized: string | null | undefined;
let cachedLayout = defaultEditorLayout;

function readSerialized(): string | null {
  try {
    return window.localStorage.getItem(layoutStorageKey);
  } catch {
    return memorySerialized;
  }
}

function getLayoutSnapshot(): EditorLayout {
  const serialized = readSerialized();

  if (serialized !== cachedSerialized) {
    cachedSerialized = serialized;
    cachedLayout = parseEditorLayout(serialized);
  }

  return cachedLayout;
}

// Server không có localStorage: render và hydrate bằng mặc định, sau đó React đọc lại bản đã lưu.
const getServerLayoutSnapshot = () => defaultEditorLayout;

function subscribeLayout(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function updateLayout(change: (current: EditorLayout) => EditorLayout): void {
  memorySerialized = JSON.stringify(change(getLayoutSnapshot()));

  try {
    window.localStorage.setItem(layoutStorageKey, memorySerialized);
  } catch {
    // Đã giữ trong memorySerialized.
  }

  listeners.forEach((listener) => listener());
}

export function useEditorLayout() {
  const layout = useSyncExternalStore(subscribeLayout, getLayoutSnapshot, getServerLayoutSnapshot);

  return {
    layout,
    setLibraryWidth: (width: number) =>
      updateLayout((current) => ({
        ...current,
        libraryWidth: clampSize(width, libraryWidthRange),
        isLibraryCollapsed: false,
      })),
    toggleLibrary: () =>
      updateLayout((current) => ({ ...current, isLibraryCollapsed: !current.isLibraryCollapsed })),
    setTimelineHeight: (height: number) =>
      updateLayout((current) => ({
        ...current,
        timelineHeight: clampSize(height, timelineHeightRange),
      })),
  };
}
