import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import {
  formatTimelineRulerLabel,
  getTimelineRulerInterval,
  getTimelineRulerMarks,
} from '../lib/timeline';

interface TimelineRulerProps {
  contentWidth: number;
  pixelsPerSecond: number;
  canScrub: boolean;
  onScrubStart: () => void;
  onScrubMove: (clientX: number) => void;
  onScrubEnd: (clientX: number) => void;
  onScrubCancel: () => void;
}

const minorTicksPerInterval = 5;

export function TimelineRuler({
  contentWidth,
  pixelsPerSecond,
  canScrub,
  onScrubStart,
  onScrubMove,
  onScrubEnd,
  onScrubCancel,
}: TimelineRulerProps) {
  const activePointerIdRef = useRef<number | null>(null);
  const interval = getTimelineRulerInterval(pixelsPerSecond);
  const marks = getTimelineRulerMarks(contentWidth / pixelsPerSecond, interval);
  const rulerStyle = {
    '--timeline-ruler-minor-spacing': `${(interval * pixelsPerSecond) / minorTicksPerInterval}px`,
  } as CSSProperties;

  const releasePointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    activePointerIdRef.current = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!canScrub || !event.isPrimary || event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    activePointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    onScrubStart();
    onScrubMove(event.clientX);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current === event.pointerId) {
      event.preventDefault();
      onScrubMove(event.clientX);
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current === event.pointerId) {
      event.preventDefault();
      releasePointer(event);
      onScrubEnd(event.clientX);
    }
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current === event.pointerId) {
      releasePointer(event);
      onScrubCancel();
    }
  };

  return (
    <div
      className={`timeline-ruler${canScrub ? ' timeline-ruler-scrubbable' : ''}`}
      style={rulerStyle}
      aria-hidden="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
    >
      {marks.map((time) => (
        <span key={time} style={{ left: time * pixelsPerSecond }}>
          {formatTimelineRulerLabel(time, interval)}
        </span>
      ))}
    </div>
  );
}
