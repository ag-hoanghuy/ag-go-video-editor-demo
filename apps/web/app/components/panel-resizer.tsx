import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { SizeRange } from '../lib/editor-layout';

interface PanelResizerProps {
  // vertical: thanh dọc chia trái/phải, kéo theo trục X; horizontal: thanh ngang chia trên/dưới.
  orientation: 'vertical' | 'horizontal';
  label: string;
  value: number;
  range: SizeRange;
  // Kéo thanh ngang lên trên làm timeline cao thêm nên hướng ngược trục Y.
  direction: 1 | -1;
  onChange: (value: number) => void;
  collapse?: { isCollapsed: boolean; onToggle: () => void };
}

const keyboardStep = 16;

export function PanelResizer({
  orientation,
  label,
  value,
  range,
  direction,
  onChange,
  collapse,
}: PanelResizerProps) {
  const sessionRef = useRef<{ pointerId: number; start: number; startValue: number } | null>(null);
  const readPointer = (event: ReactPointerEvent<HTMLElement>) =>
    orientation === 'vertical' ? event.clientX : event.clientY;

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0 || event.target !== event.currentTarget) {
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    sessionRef.current = {
      pointerId: event.pointerId,
      start: readPointer(event),
      startValue: collapse?.isCollapsed ? range.minimum : value,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const session = sessionRef.current;

    if (session?.pointerId === event.pointerId) {
      onChange(session.startValue + (readPointer(event) - session.start) * direction);
    }
  };

  const finish = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (sessionRef.current?.pointerId === event.pointerId) {
      sessionRef.current = null;
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const decreaseKey = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowDown';
    const increaseKey = orientation === 'vertical' ? 'ArrowRight' : 'ArrowUp';

    if (event.key === decreaseKey || event.key === increaseKey) {
      event.preventDefault();
      onChange(value + (event.key === increaseKey ? keyboardStep : -keyboardStep));
    }
  };

  return (
    <div
      className={`panel-resizer panel-resizer-${orientation}`}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={orientation}
      aria-valuemin={range.minimum}
      aria-valuemax={range.maximum}
      aria-valuenow={collapse?.isCollapsed ? 0 : value}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onKeyDown={handleKeyDown}
    >
      {collapse ? (
        <button
          className="panel-resizer-toggle"
          type="button"
          aria-label={collapse.isCollapsed ? 'Mở thư viện' : 'Thu gọn thư viện'}
          title={collapse.isCollapsed ? 'Mở thư viện' : 'Thu gọn thư viện'}
          onClick={collapse.onToggle}
        >
          {collapse.isCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>
      ) : null}
    </div>
  );
}
