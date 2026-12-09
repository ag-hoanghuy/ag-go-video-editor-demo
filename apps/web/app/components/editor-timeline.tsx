import { useDroppable } from '@dnd-kit/core';
import { horizontalListSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { TimelineFilmstrip } from './timeline-filmstrip';
import {
  DeleteIcon,
  DeleteLeftIcon,
  DeleteRightIcon,
  FitTimelineIcon,
  PauseIcon,
  PlayIcon,
  RedoIcon,
  SplitIcon,
  UndoIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from './timeline-icons';
import { TimelinePlayhead } from './timeline-playhead';
import { TimelineRuler } from './timeline-ruler';
import { TimelineTrimHandle } from './timeline-trim-handle';
import { getTimelineClipDndId, timelineTrackDndId, type EditorDragData } from '../lib/editor-dnd';
import type { FilmstripFrameManager } from '../lib/filmstrip-frame-manager';
import { formatMediaDuration, type LocalMediaItem } from '../lib/local-media';
import {
  clampTimelinePixelsPerSecond,
  formatTimelineTime,
  getTimelineClipBoundaries,
  getTimelineClipDuration,
  getTimelineClipWidth,
  getTimelineContentXFromTime,
  getTimelineDuration,
  getTimelineFitPixelsPerSecond,
  getTimelineTimeFromContentX,
  getTimelineTrimSnapTargets,
  getTimelineZoomRange,
  timelineEndPaddingPixels,
  type TimelineClip,
  type TimelineTrimEdge,
  type TimelineZoomRange,
} from '../lib/timeline';

interface EditorTimelineProps {
  clips: TimelineClip[];
  trimOriginClips: TimelineClip[] | null;
  mediaItems: LocalMediaItem[];
  selectedClipId: string | null;
  mediaDropIndex: number | null;
  filmstripManager: FilmstripFrameManager;
  currentTimelineTime: number;
  fitRequestVersion: number;
  canCutAtPlayhead: boolean;
  canPlay: boolean;
  canDeleteSelectedClip: boolean;
  canRedo: boolean;
  canUndo: boolean;
  isPlaying: boolean;
  onDeleteLeft: () => void;
  onDeleteRight: () => void;
  onDeleteSelectedClip: () => void;
  onRedo: () => void;
  onSeek: (time: number) => void;
  onScrubStart: () => void;
  onScrubMove: (time: number) => void;
  onScrubEnd: (time: number) => void;
  onScrubCancel: () => void;
  onSelectClip: (clip: TimelineClip) => void;
  onSplitAtPlayhead: () => void;
  onTrimCancel: () => void;
  onTrimCommit: () => void;
  onTrimClip: (
    clipId: string,
    edge: TimelineTrimEdge,
    requestedSourceTime: number,
    mediaDuration: number,
  ) => void;
  onTrimStart: (clip: TimelineClip) => void;
  onTogglePlayback: () => void;
  onUndo: () => void;
}

interface TimelineClipVisualProps {
  clip: TimelineClip;
  clipWidth: number;
  filmstripManager: FilmstripFrameManager;
  media: LocalMediaItem;
  isSelected?: boolean;
  scrollRoot: HTMLDivElement | null;
}

interface PendingZoomScroll {
  anchorTime: number;
  anchorViewportX: number;
}

const emptyTimelineDuration = 25;
const zoomSliderSteps = 1000;
const zoomButtonFactor = 1.5;
const wheelZoomSensitivity = 0.002;
const playbackFollowMargin = 48;

function TimelineClipVisual({
  clip,
  clipWidth,
  filmstripManager,
  media,
  isSelected = false,
  scrollRoot,
}: TimelineClipVisualProps) {
  return (
    <div className={`timeline-clip-visual${isSelected ? ' timeline-clip-selected' : ''}`}>
      <TimelineFilmstrip
        clip={clip}
        clipWidth={clipWidth}
        media={media}
        manager={filmstripManager}
        scrollRoot={scrollRoot}
      />
      <div className="timeline-clip-copy">
        <strong>{media.name}</strong>
        <span>{formatMediaDuration(getTimelineClipDuration(clip))}</span>
      </div>
    </div>
  );
}

function SortableTimelineClip({
  clip,
  clipStart,
  filmstripManager,
  media,
  isSelected,
  pixelsPerSecond,
  trimOffsetPixels,
  getSnapTargets,
  onSelect,
  onTrimCancel,
  onTrimCommit,
  onTrim,
  onTrimStart,
  scrollRoot,
}: {
  clip: TimelineClip;
  clipStart: number;
  filmstripManager: FilmstripFrameManager;
  media: LocalMediaItem;
  isSelected: boolean;
  pixelsPerSecond: number;
  trimOffsetPixels: number;
  getSnapTargets: (edge: TimelineTrimEdge) => number[];
  onSelect: (clip: TimelineClip) => void;
  onTrimCancel: EditorTimelineProps['onTrimCancel'];
  onTrimCommit: EditorTimelineProps['onTrimCommit'];
  onTrim: EditorTimelineProps['onTrimClip'];
  onTrimStart: EditorTimelineProps['onTrimStart'];
  scrollRoot: HTMLDivElement | null;
}) {
  const dragData = { type: 'timeline-clip', clipId: clip.id } satisfies EditorDragData;
  const { attributes, isDragging, listeners, setNodeRef, transform, transition } = useSortable({
    id: getTimelineClipDndId(clip.id),
    data: dragData,
  });
  const clipWidth = getTimelineClipWidth(clip, pixelsPerSecond);
  // Khi kéo mép trái, dời clip theo phần đã cắt để mép phải và các clip sau đứng yên; thả chuột mới dồn.
  const style: CSSProperties = {
    width: clipWidth,
    marginLeft: trimOffsetPixels,
    transform: CSS.Transform.toString(transform),
    transition,
  };
  const trimHandleProps = {
    clip,
    clipStart,
    mediaDuration: media.duration ?? clip.trimEnd,
    pixelsPerSecond,
    getSnapTargets,
    onTrimCancel,
    onTrimCommit,
    onTrimStart,
    onTrim,
  };

  return (
    <div
      ref={setNodeRef}
      className={`timeline-clip${isSelected ? ' timeline-clip-selected-container' : ''}${isDragging ? ' timeline-clip-dragging' : ''}`}
      style={style}
      aria-label={`${media.name}, ${formatMediaDuration(getTimelineClipDuration(clip))}`}
      onClick={() => onSelect(clip)}
      {...attributes}
      {...listeners}
    >
      <TimelineClipVisual
        clip={clip}
        clipWidth={clipWidth}
        filmstripManager={filmstripManager}
        media={media}
        isSelected={isSelected}
        scrollRoot={scrollRoot}
      />
      <TimelineTrimHandle edge="start" {...trimHandleProps} />
      <TimelineTrimHandle edge="end" {...trimHandleProps} />
    </div>
  );
}

function TimelineToolButton({
  label,
  shortcutLabel,
  keyShortcuts,
  disabled,
  onClick,
  children,
}: {
  label: string;
  shortcutLabel?: string;
  keyShortcuts?: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      className="timeline-tool-button"
      type="button"
      disabled={disabled}
      aria-label={label}
      aria-keyshortcuts={keyShortcuts}
      title={shortcutLabel ? `${label} (${shortcutLabel})` : label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function getContentScrollOrigin(scrollRoot: HTMLDivElement, content: HTMLDivElement): number {
  return (
    content.getBoundingClientRect().left -
    scrollRoot.getBoundingClientRect().left +
    scrollRoot.scrollLeft
  );
}

function getZoomSliderValue(pixelsPerSecond: number, range: TimelineZoomRange): number {
  const logarithmicSpan = Math.log(range.maximum) - Math.log(range.minimum);

  if (logarithmicSpan <= 0) {
    return zoomSliderSteps;
  }

  const ratio = (Math.log(pixelsPerSecond) - Math.log(range.minimum)) / logarithmicSpan;
  return Math.round(Math.min(Math.max(ratio, 0), 1) * zoomSliderSteps);
}

function getZoomFromSliderValue(value: number, range: TimelineZoomRange): number {
  const ratio = value / zoomSliderSteps;
  return Math.exp(
    Math.log(range.minimum) + ratio * (Math.log(range.maximum) - Math.log(range.minimum)),
  );
}

export function EditorTimeline({
  clips,
  trimOriginClips,
  mediaItems,
  selectedClipId,
  mediaDropIndex,
  filmstripManager,
  currentTimelineTime,
  fitRequestVersion,
  canCutAtPlayhead,
  canPlay,
  canDeleteSelectedClip,
  canRedo,
  canUndo,
  isPlaying,
  onDeleteLeft,
  onDeleteRight,
  onDeleteSelectedClip,
  onRedo,
  onSeek,
  onScrubStart,
  onScrubMove,
  onScrubEnd,
  onScrubCancel,
  onSelectClip,
  onSplitAtPlayhead,
  onTrimCancel,
  onTrimCommit,
  onTrimClip,
  onTrimStart,
  onTogglePlayback,
  onUndo,
}: EditorTimelineProps) {
  const { isOver, setNodeRef } = useDroppable({ id: timelineTrackDndId });
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const [zoomPixelsPerSecond, setZoomPixelsPerSecond] = useState<number | null>(null);
  const [appliedFitRequestVersion, setAppliedFitRequestVersion] = useState(fitRequestVersion);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const scrollContentRef = useRef<HTMLDivElement>(null);
  const pendingZoomScrollRef = useRef<PendingZoomScroll | null>(null);
  const mediaById = useMemo(
    () => new Map(mediaItems.map((media) => [media.id, media])),
    [mediaItems],
  );
  const attachScrollArea = useCallback((element: HTMLDivElement | null) => {
    scrollAreaRef.current = element;
    setScrollRoot(element);
  }, []);
  const timelineDuration = getTimelineDuration(clips);
  const hasClips = clips.length > 0;
  const fitPixelsPerSecond = getTimelineFitPixelsPerSecond(
    hasClips ? timelineDuration : emptyTimelineDuration,
    availableWidth,
  );
  const zoomRange = getTimelineZoomRange(fitPixelsPerSecond);

  // Mỗi lần thả media mới thì thu timeline về vừa khung để thấy trọn từ đầu đến cuối.
  if (appliedFitRequestVersion !== fitRequestVersion) {
    setAppliedFitRequestVersion(fitRequestVersion);
    setZoomPixelsPerSecond(availableWidth > 0 ? fitPixelsPerSecond : null);
  }

  // Giữ nguyên mức zoom khi cắt/xóa để clip không co giãn dưới tay người dùng.
  const pixelsPerSecond = hasClips
    ? (zoomPixelsPerSecond ?? fitPixelsPerSecond)
    : fitPixelsPerSecond;
  const contentWidth = Math.max(
    availableWidth,
    timelineDuration * pixelsPerSecond + timelineEndPaddingPixels,
  );
  const clipBoundaries = getTimelineClipBoundaries(clips);
  const playheadX = getTimelineContentXFromTime(
    currentTimelineTime,
    timelineDuration,
    pixelsPerSecond,
  );
  const insertionOffset =
    mediaDropIndex === null
      ? null
      : (clipBoundaries[Math.min(Math.max(0, mediaDropIndex), clips.length)] ?? 0) *
        pixelsPerSecond;

  useEffect(() => {
    if (!scrollRoot || typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setAvailableWidth(entry.contentRect.width);
      }
    });

    observer.observe(scrollRoot);
    return () => observer.disconnect();
  }, [scrollRoot]);

  useLayoutEffect(() => {
    const pendingScroll = pendingZoomScrollRef.current;
    const scrollArea = scrollAreaRef.current;
    const content = scrollContentRef.current;

    if (!pendingScroll || !scrollArea || !content) {
      return;
    }

    pendingZoomScrollRef.current = null;
    scrollArea.scrollLeft =
      getContentScrollOrigin(scrollArea, content) +
      pendingScroll.anchorTime * pixelsPerSecond -
      pendingScroll.anchorViewportX;
  }, [pixelsPerSecond]);

  useLayoutEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollLeft = 0;
    }
  }, [fitRequestVersion]);

  useEffect(() => {
    const scrollArea = scrollAreaRef.current;
    const content = scrollContentRef.current;

    if (!isPlaying || !scrollArea || !content) {
      return;
    }

    const playheadScrollX = getContentScrollOrigin(scrollArea, content) + playheadX;
    const visibleStart = scrollArea.scrollLeft;
    const visibleEnd = visibleStart + scrollArea.clientWidth;

    // Lật trang như CapCut: playhead sắp ra khỏi màn hình thì cuộn để nó quay về gần mép trái.
    if (playheadScrollX > visibleEnd - playbackFollowMargin || playheadScrollX < visibleStart) {
      scrollArea.scrollLeft = Math.max(0, playheadScrollX - playbackFollowMargin);
    }
  }, [isPlaying, playheadX]);

  const getContentXAtClientX = (clientX: number): number => {
    const content = scrollContentRef.current;
    return content ? clientX - content.getBoundingClientRect().left : 0;
  };

  const getTimeAtClientX = (clientX: number): number =>
    getTimelineTimeFromContentX(getContentXAtClientX(clientX), timelineDuration, pixelsPerSecond);

  const applyZoom = (requestedPixelsPerSecond: number, anchorClientX?: number) => {
    const scrollArea = scrollAreaRef.current;
    const content = scrollContentRef.current;

    if (!hasClips || !scrollArea || !content) {
      return;
    }

    const nextPixelsPerSecond = clampTimelinePixelsPerSecond(requestedPixelsPerSecond, zoomRange);
    const viewportRectangle = scrollArea.getBoundingClientRect();
    const playheadClientX = content.getBoundingClientRect().left + playheadX;
    const playheadIsVisible =
      playheadClientX >= viewportRectangle.left && playheadClientX <= viewportRectangle.right;
    // Giữ điểm dưới chuột (khi lăn) hoặc playhead (khi bấm nút) đứng yên trên màn hình lúc zoom.
    const resolvedAnchorClientX =
      anchorClientX ??
      (playheadIsVisible ? playheadClientX : viewportRectangle.left + viewportRectangle.width / 2);

    pendingZoomScrollRef.current = {
      anchorTime: getContentXAtClientX(resolvedAnchorClientX) / pixelsPerSecond,
      anchorViewportX: resolvedAnchorClientX - viewportRectangle.left,
    };
    setZoomPixelsPerSecond(nextPixelsPerSecond);
  };

  const handleZoomToFit = () => {
    setZoomPixelsPerSecond(fitPixelsPerSecond);

    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollLeft = 0;
    }
  };

  const handleZoomWheel = useEffectEvent((event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) {
      return;
    }

    event.preventDefault();
    applyZoom(pixelsPerSecond * Math.exp(-event.deltaY * wheelZoomSensitivity), event.clientX);
  });

  useEffect(() => {
    if (!scrollRoot) {
      return;
    }

    const listener = (event: WheelEvent) => handleZoomWheel(event);
    scrollRoot.addEventListener('wheel', listener, { passive: false });
    return () => scrollRoot.removeEventListener('wheel', listener);
  }, [scrollRoot]);

  const handleTimelineClick = (event: MouseEvent<HTMLDivElement>) => {
    const isRulerClick =
      event.target instanceof Element && event.target.closest('.timeline-ruler') !== null;

    if (timelineDuration > 0 && !isRulerClick) {
      onSeek(getTimeAtClientX(event.clientX));
    }
  };

  const getTrimSnapTargets = (clipId: string, edge: TimelineTrimEdge) =>
    getTimelineTrimSnapTargets(clips, clipId, edge, currentTimelineTime);

  return (
    <section className="timeline-shell" aria-label="Dòng thời gian">
      <div className="timeline-toolbar-shell">
        <div className="timeline-tool-group">
          <TimelineToolButton
            label="Hoàn tác"
            shortcutLabel="Ctrl+Z"
            keyShortcuts="Control+Z Meta+Z"
            disabled={!canUndo}
            onClick={onUndo}
          >
            <UndoIcon />
          </TimelineToolButton>
          <TimelineToolButton
            label="Làm lại"
            shortcutLabel="Ctrl+Y"
            keyShortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
            disabled={!canRedo}
            onClick={onRedo}
          >
            <RedoIcon />
          </TimelineToolButton>
          <span className="timeline-tool-divider" aria-hidden="true" />
          <TimelineToolButton
            label="Tách tại playhead"
            shortcutLabel="Ctrl+B"
            keyShortcuts="Control+B Meta+B"
            disabled={!canCutAtPlayhead}
            onClick={onSplitAtPlayhead}
          >
            <SplitIcon />
          </TimelineToolButton>
          <TimelineToolButton
            label="Xóa phần bên trái playhead"
            shortcutLabel="Q"
            keyShortcuts="Q"
            disabled={!canCutAtPlayhead}
            onClick={onDeleteLeft}
          >
            <DeleteLeftIcon />
          </TimelineToolButton>
          <TimelineToolButton
            label="Xóa phần bên phải playhead"
            shortcutLabel="W"
            keyShortcuts="W"
            disabled={!canCutAtPlayhead}
            onClick={onDeleteRight}
          >
            <DeleteRightIcon />
          </TimelineToolButton>
          <TimelineToolButton
            label="Xóa clip đang chọn"
            shortcutLabel="Delete"
            keyShortcuts="Delete Backspace"
            disabled={!canDeleteSelectedClip}
            onClick={onDeleteSelectedClip}
          >
            <DeleteIcon />
          </TimelineToolButton>
        </div>

        <div className="timeline-transport">
          <button
            className={`timeline-play-button${isPlaying ? ' timeline-play-button-active' : ''}`}
            type="button"
            disabled={!canPlay}
            aria-pressed={isPlaying}
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
            aria-keyshortcuts="Space"
            title={`${isPlaying ? 'Tạm dừng' : 'Phát'} (Space)`}
            onClick={onTogglePlayback}
          >
            {isPlaying ? <PauseIcon /> : <PlayIcon />}
          </button>
          <span className="timeline-time">
            <strong>{formatTimelineTime(currentTimelineTime)}</strong>
            <span aria-hidden="true">|</span>
            {formatTimelineTime(timelineDuration)}
          </span>
        </div>

        <div className="timeline-zoom-group">
          <TimelineToolButton label="Vừa khung" disabled={!hasClips} onClick={handleZoomToFit}>
            <FitTimelineIcon />
          </TimelineToolButton>
          <TimelineToolButton
            label="Thu nhỏ"
            shortcutLabel="Ctrl+lăn chuột"
            disabled={!hasClips || pixelsPerSecond <= zoomRange.minimum}
            onClick={() => applyZoom(pixelsPerSecond / zoomButtonFactor)}
          >
            <ZoomOutIcon />
          </TimelineToolButton>
          <input
            className="timeline-zoom-slider"
            type="range"
            min={0}
            max={zoomSliderSteps}
            step={1}
            value={getZoomSliderValue(pixelsPerSecond, zoomRange)}
            disabled={!hasClips}
            aria-label="Mức thu phóng dòng thời gian"
            onChange={(event) =>
              applyZoom(getZoomFromSliderValue(Number(event.currentTarget.value), zoomRange))
            }
          />
          <TimelineToolButton
            label="Phóng to"
            shortcutLabel="Ctrl+lăn chuột"
            disabled={!hasClips || pixelsPerSecond >= zoomRange.maximum}
            onClick={() => applyZoom(pixelsPerSecond * zoomButtonFactor)}
          >
            <ZoomInIcon />
          </TimelineToolButton>
        </div>
      </div>

      <div className="timeline-content-shell">
        <div className="timeline-track-label">
          <span aria-hidden="true">▣</span>
          <strong>Video 1</strong>
        </div>
        <div ref={attachScrollArea} className="timeline-scroll-area">
          <div
            ref={scrollContentRef}
            className="timeline-scroll-content"
            style={{ width: contentWidth }}
            onClick={handleTimelineClick}
          >
            <TimelineRuler
              contentWidth={contentWidth}
              pixelsPerSecond={pixelsPerSecond}
              canScrub={timelineDuration > 0}
              onScrubStart={onScrubStart}
              onScrubMove={(clientX) => onScrubMove(getTimeAtClientX(clientX))}
              onScrubEnd={(clientX) => onScrubEnd(getTimeAtClientX(clientX))}
              onScrubCancel={onScrubCancel}
            />
            <div
              ref={setNodeRef}
              className={`timeline-track-surface${isOver ? ' timeline-track-surface-over' : ''}`}
            >
              {hasClips ? (
                <SortableContext
                  items={clips.map((clip) => getTimelineClipDndId(clip.id))}
                  strategy={horizontalListSortingStrategy}
                >
                  <div className="timeline-clips" role="list">
                    {clips.map((clip, clipIndex) => {
                      const media = mediaById.get(clip.mediaId);
                      const originClip = trimOriginClips?.find((item) => item.id === clip.id);
                      const trimOffsetPixels = originClip
                        ? (clip.trimStart - originClip.trimStart) * pixelsPerSecond
                        : 0;

                      return media ? (
                        <SortableTimelineClip
                          key={clip.id}
                          clip={clip}
                          clipStart={clipBoundaries[clipIndex] ?? 0}
                          filmstripManager={filmstripManager}
                          media={media}
                          isSelected={clip.id === selectedClipId}
                          pixelsPerSecond={pixelsPerSecond}
                          trimOffsetPixels={trimOffsetPixels}
                          getSnapTargets={(edge) => getTrimSnapTargets(clip.id, edge)}
                          onSelect={onSelectClip}
                          onTrimCancel={onTrimCancel}
                          onTrimCommit={onTrimCommit}
                          onTrim={onTrimClip}
                          onTrimStart={onTrimStart}
                          scrollRoot={scrollRoot}
                        />
                      ) : null;
                    })}
                  </div>
                </SortableContext>
              ) : (
                <div className="empty-video-track">
                  <span aria-hidden="true">＋</span>
                  <div>
                    <strong>Kéo video từ Thư viện xuống đây để bắt đầu.</strong>
                    <p>Video sẽ được nối liền nhau theo thứ tự thả.</p>
                  </div>
                </div>
              )}
              {insertionOffset !== null ? (
                <span
                  className="timeline-drop-indicator"
                  style={{ left: insertionOffset }}
                  aria-hidden="true"
                />
              ) : null}
            </div>
            {hasClips ? (
              <TimelinePlayhead
                currentTime={currentTimelineTime}
                positionX={playheadX}
                onScrubStart={onScrubStart}
                onScrubMove={(clientX) => onScrubMove(getTimeAtClientX(clientX))}
                onScrubEnd={(clientX) => onScrubEnd(getTimeAtClientX(clientX))}
                onScrubCancel={onScrubCancel}
              />
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
