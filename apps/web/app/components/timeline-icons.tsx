import type { ReactNode } from 'react';

function TimelineIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="timeline-icon"
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function SplitIcon() {
  return (
    <TimelineIcon>
      <path d="M9 2.5v13" />
      <path d="M6 4.5H3.5v9H6" />
      <path d="M12 4.5h2.5v9H12" />
    </TimelineIcon>
  );
}

export function DeleteLeftIcon() {
  return (
    <TimelineIcon>
      <path d="M8 2.5v13" />
      <path d="M11 4.5h3.5v9H11" />
      <path d="m2.5 7 3 4" />
      <path d="m5.5 7-3 4" />
    </TimelineIcon>
  );
}

export function DeleteRightIcon() {
  return (
    <TimelineIcon>
      <path d="M10 2.5v13" />
      <path d="M7 4.5H3.5v9H7" />
      <path d="m12.5 7 3 4" />
      <path d="m15.5 7-3 4" />
    </TimelineIcon>
  );
}

export function DeleteIcon() {
  return (
    <TimelineIcon>
      <path d="M3 5h12" />
      <path d="M7 5V3.5h4V5" />
      <path d="M4.5 5l.8 9.5h7.4l.8-9.5" />
      <path d="M7.5 8v4" />
      <path d="M10.5 8v4" />
    </TimelineIcon>
  );
}

export function UndoIcon() {
  return (
    <TimelineIcon>
      <path d="M6 4 3 7l3 3" />
      <path d="M3.5 7H11a4 4 0 0 1 0 8H8" />
    </TimelineIcon>
  );
}

export function RedoIcon() {
  return (
    <TimelineIcon>
      <path d="m12 4 3 3-3 3" />
      <path d="M14.5 7H7a4 4 0 0 0 0 8h3" />
    </TimelineIcon>
  );
}

export function PlayIcon() {
  return (
    <TimelineIcon>
      <path d="M6 4.2v9.6L13.5 9z" fill="currentColor" />
    </TimelineIcon>
  );
}

export function PauseIcon() {
  return (
    <TimelineIcon>
      <path d="M6.5 4.5v9" strokeWidth="2.4" />
      <path d="M11.5 4.5v9" strokeWidth="2.4" />
    </TimelineIcon>
  );
}

export function ZoomOutIcon() {
  return (
    <TimelineIcon>
      <circle cx="9" cy="9" r="6.5" />
      <path d="M6 9h6" />
    </TimelineIcon>
  );
}

export function ZoomInIcon() {
  return (
    <TimelineIcon>
      <circle cx="9" cy="9" r="6.5" />
      <path d="M6 9h6" />
      <path d="M9 6v6" />
    </TimelineIcon>
  );
}

export function FitTimelineIcon() {
  return (
    <TimelineIcon>
      <path d="M2.5 6V3.5H5" />
      <path d="M13 3.5h2.5V6" />
      <path d="M15.5 12v2.5H13" />
      <path d="M5 14.5H2.5V12" />
      <path d="M6 9h6" />
      <path d="m7.5 7.5-1.5 1.5 1.5 1.5" />
      <path d="m10.5 7.5 1.5 1.5-1.5 1.5" />
    </TimelineIcon>
  );
}

export function SpeakerIcon() {
  return (
    <TimelineIcon>
      <path d="M3 7v4h3l4 3.5v-11L6 7z" />
      <path d="M12.5 6.5a3.5 3.5 0 0 1 0 5" />
      <path d="M14.5 4.5a6.4 6.4 0 0 1 0 9" />
    </TimelineIcon>
  );
}

export function SpeakerMutedIcon() {
  return (
    <TimelineIcon>
      <path d="M3 7v4h3l4 3.5v-11L6 7z" />
      <path d="m12.5 7 4 4" />
      <path d="m16.5 7-4 4" />
    </TimelineIcon>
  );
}
