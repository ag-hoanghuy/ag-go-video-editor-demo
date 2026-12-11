import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { TimelineClipTransform } from '../lib/timeline';
import type { LayerBox } from '../lib/timeline-layers';

interface PreviewSelectionProps {
  box: LayerBox;
  frame: { width: number; height: number };
  transform: TimelineClipTransform;
  onTransformStart: () => void;
  // scaleFactor tính so với lúc bắt đầu kéo; chữ dùng nó để đổi cỡ chữ thay cho scale.
  onTransformChange: (change: { x: number; y: number; scaleFactor: number }) => void;
  onTransformEnd: () => void;
  onTransformCancel: () => void;
}

interface DragSession {
  pointerId: number;
  mode: 'move' | 'scale';
  startX: number;
  startY: number;
  startTransform: TimelineClipTransform;
  centerX: number;
  centerY: number;
  startDistance: number;
}

// Kéo gần tâm khung thì hút vào tâm như CapCut.
const centerSnapPixels = 6;
const minimumScaleFactor = 0.05;
const maximumScaleFactor = 20;

export function PreviewSelection({
  box,
  frame,
  transform,
  onTransformStart,
  onTransformChange,
  onTransformEnd,
  onTransformCancel,
}: PreviewSelectionProps) {
  const sessionRef = useRef<DragSession | null>(null);
  const halfWidth = frame.width / 2;
  const halfHeight = frame.height / 2;

  const begin = (mode: DragSession['mode'], event: ReactPointerEvent<HTMLElement>) => {
    if (!event.isPrimary || event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const frameRectangle = event.currentTarget.closest('.preview-canvas')?.getBoundingClientRect();
    const centerClientX = (frameRectangle?.left ?? 0) + box.centerX;
    const centerClientY = (frameRectangle?.top ?? 0) + box.centerY;

    sessionRef.current = {
      pointerId: event.pointerId,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      startTransform: transform,
      centerX: centerClientX,
      centerY: centerClientY,
      startDistance: Math.max(
        1,
        Math.hypot(event.clientX - centerClientX, event.clientY - centerClientY),
      ),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    onTransformStart();
  };

  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const session = sessionRef.current;

    if (!session || session.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    const deltaX = event.clientX - session.startX;
    const deltaY = event.clientY - session.startY;

    if (session.mode === 'move') {
      const x = session.startTransform.x + deltaX / halfWidth;
      const y = session.startTransform.y - deltaY / halfHeight;
      onTransformChange({
        x: Math.abs(x * halfWidth) <= centerSnapPixels ? 0 : x,
        y: Math.abs(y * halfHeight) <= centerSnapPixels ? 0 : y,
        scaleFactor: 1,
      });
      return;
    }

    const distance = Math.hypot(event.clientX - session.centerX, event.clientY - session.centerY);
    const scaleFactor = Math.min(
      maximumScaleFactor,
      Math.max(minimumScaleFactor, distance / session.startDistance),
    );

    onTransformChange({ x: session.startTransform.x, y: session.startTransform.y, scaleFactor });
  };

  const finish = (event: ReactPointerEvent<HTMLElement>, isCancelled: boolean) => {
    const session = sessionRef.current;

    if (!session || session.pointerId !== event.pointerId) {
      return;
    }

    sessionRef.current = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (isCancelled) {
      onTransformCancel();
    } else {
      onTransformEnd();
    }
  };

  const handlers = {
    onPointerMove: move,
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => finish(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => finish(event, true),
  };

  return (
    <div
      className="preview-selection"
      style={{
        left: box.centerX - box.width / 2,
        top: box.centerY - box.height / 2,
        width: box.width,
        height: box.height,
        // Khung chọn xoay cùng clip; thu phóng tính theo khoảng cách tới tâm nên không đổi.
        transform: transform.rotation ? `rotate(${transform.rotation}deg)` : undefined,
      }}
      aria-label="Kéo để dời vị trí"
      onPointerDown={(event) => begin('move', event)}
      {...handlers}
    >
      <span
        className="preview-selection-handle"
        aria-label="Kéo để thu phóng"
        onPointerDown={(event) => begin('scale', event)}
        {...handlers}
      />
    </div>
  );
}
