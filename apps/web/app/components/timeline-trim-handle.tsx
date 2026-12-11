import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  getTimelineClipDuration,
  getTimelineClipSpeed,
  getTimelineSecondsFromPixelDelta,
  snapTimelineTime,
  type TimelineClip,
  type TimelineTrimEdge,
} from '../lib/timeline';

interface TimelineTrimHandleProps {
  clip: TimelineClip;
  clipStart: number;
  edge: TimelineTrimEdge;
  mediaDuration: number;
  pixelsPerSecond: number;
  getSnapTargets: (edge: TimelineTrimEdge) => number[];
  onTrimCancel: () => void;
  onTrimCommit: () => void;
  onTrimStart: (clip: TimelineClip) => void;
  onTrim: (
    clipId: string,
    edge: TimelineTrimEdge,
    requestedSourceTime: number,
    mediaDuration: number,
  ) => void;
}

interface TrimSession {
  pointerId: number;
  initialClientX: number;
  initialSourceTime: number;
  initialEdgeTime: number;
  pixelsPerSecond: number;
  snapTargets: number[];
}

const snapThresholdPixels = 8;

export function TimelineTrimHandle({
  clip,
  clipStart,
  edge,
  mediaDuration,
  pixelsPerSecond,
  getSnapTargets,
  onTrimCancel,
  onTrimCommit,
  onTrimStart,
  onTrim,
}: TimelineTrimHandleProps) {
  const sessionRef = useRef<TrimSession | null>(null);
  const [isTrimming, setIsTrimming] = useState(false);

  const updateTrim = (clientX: number) => {
    const session = sessionRef.current;

    if (!session) {
      return;
    }

    const deltaSeconds = getTimelineSecondsFromPixelDelta(
      clientX - session.initialClientX,
      session.pixelsPerSecond,
    );
    const edgeTime = snapTimelineTime(
      session.initialEdgeTime + deltaSeconds,
      session.snapTargets,
      snapThresholdPixels / session.pixelsPerSecond,
    );

    // Kéo 1 giây trên timeline của clip chạy 2× là 2 giây nguồn.
    onTrim(
      clip.id,
      edge,
      session.initialSourceTime + (edgeTime - session.initialEdgeTime) * getTimelineClipSpeed(clip),
      mediaDuration,
    );
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    sessionRef.current = {
      pointerId: event.pointerId,
      initialClientX: event.clientX,
      initialSourceTime: edge === 'start' ? clip.trimStart : clip.trimEnd,
      initialEdgeTime: edge === 'start' ? clipStart : clipStart + getTimelineClipDuration(clip),
      pixelsPerSecond,
      snapTargets: getSnapTargets(edge),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsTrimming(true);
    onTrimStart(clip);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (sessionRef.current?.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    updateTrim(event.clientX);
  };

  const finishTrimming = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (sessionRef.current?.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    updateTrim(event.clientX);
    sessionRef.current = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    setIsTrimming(false);
    onTrimCommit();
  };

  const cancelTrimming = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (sessionRef.current?.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    sessionRef.current = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    setIsTrimming(false);
    onTrimCancel();
  };

  const handleLostPointerCapture = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (sessionRef.current?.pointerId === event.pointerId) {
      sessionRef.current = null;
      setIsTrimming(false);
      onTrimCancel();
    }
  };

  return (
    <button
      className={`timeline-trim-handle timeline-trim-handle-${edge}${isTrimming ? ' timeline-trim-handle-active' : ''}`}
      type="button"
      tabIndex={-1}
      aria-label={edge === 'start' ? 'Cắt mép trái video' : 'Cắt mép phải video'}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishTrimming}
      onPointerCancel={cancelTrimming}
      onLostPointerCapture={handleLostPointerCapture}
    />
  );
}
