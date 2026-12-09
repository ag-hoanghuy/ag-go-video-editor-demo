'use client';

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
} from '@dnd-kit/core';
import type { ChangeEvent, ReactNode, RefObject } from 'react';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { EditorDragOverlay } from './editor-drag-overlay';
import { EditorTimeline } from './editor-timeline';
import { MediaLibrary } from './media-library';
import { ProjectMenu, ProjectSaveStatus } from './project-menu';
import type { AssetResponse } from '@ag-go-video-editor/shared';
import { useFilmstripFrameManager } from '../hooks/use-filmstrip-frame-manager';
import { useMediaUploads } from '../hooks/use-media-uploads';
import { useProjectPersistence } from '../hooks/use-project-persistence';
import { useThrottledValue } from '../hooks/use-throttled-value';
import { useTimelineAudioLayers } from '../hooks/use-timeline-audio-layers';
import { useVideoLoading } from '../hooks/use-video-loading';
import {
  useLocalVideoPreview,
  type LocalVideoPreviewTarget,
  type PreviewControlMode,
  type PreviewPlayerIndex,
} from '../hooks/use-local-video-preview';
import { deleteAsset, listAssets } from '../lib/assets-api';
import { readEditorDragData, type EditorDragData } from '../lib/editor-dnd';
import {
  createLibraryMediaItem,
  createLocalVideoThumbnail,
  formatMediaDuration,
  getLocalMediaErrorMessage,
  getMediaContentType,
  getMediaKind,
  isAbortError,
  readLocalVideoDuration,
  type LocalMediaItem,
} from '../lib/local-media';
import {
  clampTimelineTime,
  getTimelinePositionAtTime,
  type TimelineClip,
  type TimelineTrimEdge,
} from '../lib/timeline';
import {
  addTimelineClip,
  createTimelineClip,
  deleteTimelineTrackClip,
  findTimelineClip,
  finishTimelineTrim,
  flattenTimelineTracks,
  getAllTimelineClips,
  getTimelineCutTarget,
  getTimelineTracksDuration,
  moveTimelineClip,
  removeTimelineClipSide,
  splitTimelineTrackClip,
  toggleTimelineTrackMute,
  trimTimelineTrackClip,
  type TimelineCutSide,
  type TimelineDropTarget,
  type TimelineTrack,
} from '../lib/timeline-tracks';
import {
  beginTimelineTrimTransaction,
  cancelTimelineTrimTransaction,
  clearTimelineHistory,
  commitTimelineEdit,
  commitTimelineTrimTransaction,
  createTimelineHistoryState,
  redoTimelineEdit,
  setTimelineHistorySelection,
  undoTimelineEdit,
  updateTimelineTrimTransaction,
  type TimelineHistoryState,
} from '../lib/timeline-history';

interface EditorState {
  mediaItems: LocalMediaItem[];
  activeMediaId: string | null;
  timelineHistory: TimelineHistoryState;
}

type MediaItemChanges = Partial<
  Pick<
    LocalMediaItem,
    | 'duration'
    | 'thumbnailUrl'
    | 'status'
    | 'errorMessage'
    | 'assetId'
    | 'upload'
    | 'objectUrl'
    | 'proxyStatus'
  >
>;

type EditorAction =
  | { type: 'add-media'; items: LocalMediaItem[] }
  | { type: 'update-media'; id: string; changes: MediaItemChanges }
  | { type: 'select-media'; id: string }
  | { type: 'remove-media'; id: string }
  | { type: 'remove-upload-placeholder'; id: string }
  | {
      type: 'add-timeline-clip';
      clip: TimelineClip;
      target: TimelineDropTarget;
      newTrackId: string;
    }
  | { type: 'move-timeline-clip'; clipId: string; target: TimelineDropTarget; newTrackId: string }
  | { type: 'select-timeline-clip'; clip: TimelineClip }
  | {
      type: 'trim-timeline-clip';
      clipId: string;
      edge: TimelineTrimEdge;
      requestedSourceTime: number;
      mediaDuration: number;
    }
  | {
      type: 'split-timeline-clip';
      clipId: string;
      sourceTime: number;
      leftClipId: string;
      rightClipId: string;
    }
  | {
      type: 'remove-timeline-clip-side';
      clipId: string;
      side: TimelineCutSide;
      sourceTime: number;
    }
  | { type: 'delete-timeline-clip'; clipId: string }
  | { type: 'toggle-track-mute'; trackId: string }
  | { type: 'begin-timeline-trim'; clipId: string }
  | { type: 'commit-timeline-trim' }
  | { type: 'cancel-timeline-trim' }
  | { type: 'load-timeline'; tracks: TimelineTrack[] }
  | { type: 'undo-timeline-edit' }
  | { type: 'redo-timeline-edit' };

// Máy chủ tạo proxy chạy nền; hỏi lại định kỳ để đổi sang proxy khi xong mà không cần nạp lại trang.
const previewProxyPollIntervalMs = 10_000;
// Khi kéo mép cắt, xem trước chỉ tua theo nhịp này thay vì mỗi lần chuột di chuyển.
const trimPreviewSeekIntervalMs = 150;
// URL ký xem media hết hạn sau 6 giờ (R2_PLAYBACK_URL_TTL_SECONDS); làm mới sớm để mở editor lâu không bị lỗi.
const mediaUrlRefreshIntervalMs = 2 * 60 * 60 * 1000;
const previewLoadingDelayMs = 300;

// Chưa đọc được frame rate từ media nên bước khung hình bằng phím mũi tên lấy theo 30 fps.
const keyboardFrameStepSeconds = 1 / 30;

const unplayableMovMessage =
  'Trình duyệt không phát được video MOV này (có thể do mã hóa HEVC). Tệp vẫn được tải lên.';

interface ManagedMediaResource {
  objectUrl: string;
  thumbnailUrl: string | null;
  abortController: AbortController;
}

interface PreviewWorkspaceProps {
  activePlayerIndex: PreviewPlayerIndex;
  firstPlayerRef: RefObject<HTMLVideoElement | null>;
  isPlaying: boolean;
  isTimelineGap: boolean;
  media: LocalMediaItem | null;
  playbackError: string | null;
  secondPlayerRef: RefObject<HTMLVideoElement | null>;
  target: LocalVideoPreviewTarget | null;
}

const initialEditorState: EditorState = {
  mediaItems: [],
  activeMediaId: null,
  timelineHistory: createTimelineHistoryState(),
};

function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'add-media':
      return {
        ...state,
        mediaItems: [...state.mediaItems, ...action.items],
        activeMediaId: state.activeMediaId ?? action.items[0]?.id ?? null,
      };
    case 'update-media':
      return {
        ...state,
        mediaItems: state.mediaItems.map((item) =>
          item.id === action.id ? { ...item, ...action.changes } : item,
        ),
      };
    case 'select-media':
      return state.mediaItems.some((item) => item.id === action.id)
        ? { ...state, activeMediaId: action.id }
        : state;
    case 'remove-media': {
      const removedIndex = state.mediaItems.findIndex((item) => item.id === action.id);

      if (removedIndex === -1) {
        return state;
      }

      const mediaItems = state.mediaItems.filter((item) => item.id !== action.id);
      const activeMediaId =
        state.activeMediaId === action.id
          ? (mediaItems[Math.min(removedIndex, mediaItems.length - 1)]?.id ?? null)
          : state.activeMediaId;

      return {
        ...state,
        mediaItems,
        activeMediaId,
        timelineHistory: clearTimelineHistory(state.timelineHistory),
      };
    }
    case 'remove-upload-placeholder':
      // Mục tải dở từ máy chủ chưa từng lên timeline nên không cần xóa lịch sử undo.
      return {
        ...state,
        mediaItems: state.mediaItems.filter((item) => item.id !== action.id),
        activeMediaId: state.activeMediaId === action.id ? null : state.activeMediaId,
      };
    case 'add-timeline-clip':
      return {
        ...state,
        timelineHistory: commitTimelineEdit(state.timelineHistory, {
          tracks: addTimelineClip(
            state.timelineHistory.present.tracks,
            action.clip,
            action.target,
            action.newTrackId,
          ),
          selectedClipId: action.clip.id,
        }),
        activeMediaId: action.clip.mediaId,
      };
    case 'move-timeline-clip': {
      const tracks = moveTimelineClip(
        state.timelineHistory.present.tracks,
        action.clipId,
        action.target,
        action.newTrackId,
      );

      return tracks
        ? {
            ...state,
            timelineHistory: commitTimelineEdit(state.timelineHistory, {
              tracks,
              selectedClipId: action.clipId,
            }),
          }
        : state;
    }
    case 'select-timeline-clip':
      return findTimelineClip(state.timelineHistory.present.tracks, action.clip.id)
        ? {
            ...state,
            timelineHistory: setTimelineHistorySelection(state.timelineHistory, action.clip.id),
            activeMediaId: action.clip.mediaId,
          }
        : state;
    case 'trim-timeline-clip': {
      const present = state.timelineHistory.present;
      const location = findTimelineClip(present.tracks, action.clipId);

      if (!location) {
        return state;
      }

      return {
        ...state,
        timelineHistory: updateTimelineTrimTransaction(state.timelineHistory, {
          tracks: trimTimelineTrackClip(
            present.tracks,
            action.clipId,
            action.edge,
            action.requestedSourceTime,
            action.mediaDuration,
          ),
          selectedClipId: action.clipId,
        }),
        activeMediaId: location.clip.mediaId,
      };
    }
    case 'split-timeline-clip': {
      const location = findTimelineClip(state.timelineHistory.present.tracks, action.clipId);
      const tracks = splitTimelineTrackClip(
        state.timelineHistory.present.tracks,
        action.clipId,
        action.sourceTime,
        action.leftClipId,
        action.rightClipId,
      );

      if (!location || !tracks) {
        return state;
      }

      return {
        ...state,
        timelineHistory: commitTimelineEdit(state.timelineHistory, {
          tracks,
          selectedClipId: action.rightClipId,
        }),
        activeMediaId: location.clip.mediaId,
      };
    }
    case 'remove-timeline-clip-side': {
      const tracks = removeTimelineClipSide(
        state.timelineHistory.present.tracks,
        action.clipId,
        action.side,
        action.sourceTime,
      );
      const location = tracks ? findTimelineClip(tracks, action.clipId) : null;

      if (!tracks || !location) {
        return state;
      }

      return {
        ...state,
        timelineHistory: commitTimelineEdit(state.timelineHistory, {
          tracks,
          selectedClipId: action.clipId,
        }),
        activeMediaId: location.clip.mediaId,
      };
    }
    case 'delete-timeline-clip': {
      const present = state.timelineHistory.present;
      const location = findTimelineClip(present.tracks, action.clipId);

      if (!location) {
        return state;
      }

      const tracks = deleteTimelineTrackClip(present.tracks, action.clipId);
      const remainingClips = tracks.find((track) => track.id === location.track.id)?.clips ?? [];
      const selectedClip =
        present.selectedClipId === action.clipId
          ? (remainingClips[Math.min(location.clipIndex, remainingClips.length - 1)] ?? null)
          : (findTimelineClip(tracks, present.selectedClipId ?? '')?.clip ?? null);

      return {
        ...state,
        timelineHistory: commitTimelineEdit(state.timelineHistory, {
          tracks,
          selectedClipId: selectedClip?.id ?? null,
        }),
        activeMediaId: selectedClip?.mediaId ?? state.activeMediaId,
      };
    }
    case 'toggle-track-mute':
      return {
        ...state,
        timelineHistory: commitTimelineEdit(state.timelineHistory, {
          ...state.timelineHistory.present,
          tracks: toggleTimelineTrackMute(state.timelineHistory.present.tracks, action.trackId),
        }),
      };
    case 'begin-timeline-trim': {
      const location = findTimelineClip(state.timelineHistory.present.tracks, action.clipId);

      return location
        ? {
            ...state,
            timelineHistory: beginTimelineTrimTransaction(state.timelineHistory, location.clip.id),
            activeMediaId: location.clip.mediaId,
          }
        : state;
    }
    case 'commit-timeline-trim': {
      const present = state.timelineHistory.present;
      // Kéo mép trái trên track chính chỉ dồn clip khi thả chuột.
      const finishedTrim = updateTimelineTrimTransaction(state.timelineHistory, {
        ...present,
        tracks: finishTimelineTrim(present.tracks),
      });

      return {
        ...state,
        timelineHistory: commitTimelineTrimTransaction(finishedTrim),
      };
    }
    case 'cancel-timeline-trim':
      return {
        ...state,
        timelineHistory: cancelTimelineTrimTransaction(state.timelineHistory),
      };
    case 'load-timeline':
      // Mở dự án là điểm bắt đầu mới: không cho hoàn tác về timeline trước khi mở.
      return {
        ...state,
        timelineHistory: createTimelineHistoryState({
          tracks: action.tracks,
          selectedClipId: null,
        }),
      };
    case 'undo-timeline-edit': {
      const timelineHistory = undoTimelineEdit(state.timelineHistory);
      const selectedClip = findTimelineClip(
        timelineHistory.present.tracks,
        timelineHistory.present.selectedClipId ?? '',
      )?.clip;

      return {
        ...state,
        timelineHistory,
        activeMediaId: selectedClip?.mediaId ?? state.activeMediaId,
      };
    }
    case 'redo-timeline-edit': {
      const timelineHistory = redoTimelineEdit(state.timelineHistory);
      const selectedClip = findTimelineClip(
        timelineHistory.present.tracks,
        timelineHistory.present.selectedClipId ?? '',
      )?.clip;

      return {
        ...state,
        timelineHistory,
        activeMediaId: selectedClip?.mediaId ?? state.activeMediaId,
      };
    }
  }
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target.matches('input, textarea, select') ||
    target.isContentEditable ||
    target.closest('[contenteditable="true"]') !== null
  );
}

function TopBar({ children }: { children: ReactNode }) {
  return (
    <header className="editor-topbar">
      <div className="editor-brand">
        <span className="editor-logo" aria-hidden="true">
          AG
        </span>
        <div>
          <strong>Trình chỉnh sửa video</strong>
          <span>Thư viện lưu trên máy chủ</span>
        </div>
      </div>

      {children}
    </header>
  );
}

function ToolRail() {
  return (
    <nav className="tool-rail" aria-label="Công cụ chỉnh sửa">
      <button className="tool-rail-item tool-rail-item-active" type="button" aria-current="page">
        <span className="tool-rail-icon" aria-hidden="true">
          ▣
        </span>
        <span>Phương tiện</span>
      </button>
      <button className="tool-rail-item" type="button" disabled>
        <span className="tool-rail-icon" aria-hidden="true">
          ♪
        </span>
        <span>Âm thanh</span>
      </button>
      <button className="tool-rail-item" type="button" disabled>
        <span className="tool-rail-icon tool-rail-text-icon" aria-hidden="true">
          T
        </span>
        <span>Văn bản</span>
      </button>
      <button className="tool-rail-item" type="button" disabled>
        <span className="tool-rail-icon" aria-hidden="true">
          ✦
        </span>
        <span>Hiệu ứng</span>
      </button>
    </nav>
  );
}

function PreviewWorkspace({
  activePlayerIndex,
  firstPlayerRef,
  isPlaying,
  isTimelineGap,
  media,
  playbackError,
  secondPlayerRef,
  target,
}: PreviewWorkspaceProps) {
  const showLibraryControls = Boolean(media && !isPlaying && target?.mode === 'library');
  const isVideoMedia = media?.kind === 'video';
  const firstPlayerIsActive = isVideoMedia && activePlayerIndex === 0;
  const secondPlayerIsActive = isVideoMedia && activePlayerIndex === 1;
  const isVideoLoading = useVideoLoading(
    activePlayerIndex === 0 ? firstPlayerRef : secondPlayerRef,
    isVideoMedia,
    previewLoadingDelayMs,
  );

  return (
    <section className="preview-workspace" aria-label="Khu vực xem trước">
      <div className="preview-toolbar">
        <div>
          <span className="panel-kicker">Xem trước</span>
          <strong>{media?.name ?? 'Chưa chọn phương tiện'}</strong>
        </div>
        <span className="preview-duration">{formatMediaDuration(media?.duration ?? null)}</span>
      </div>

      <div className="preview-stage">
        <video
          ref={firstPlayerRef}
          className={`local-video-player ${
            firstPlayerIsActive ? 'local-video-player-active' : 'local-video-player-standby'
          }`}
          preload="auto"
          controls={showLibraryControls && firstPlayerIsActive}
          playsInline
          aria-hidden={!firstPlayerIsActive}
        >
          Trình duyệt của bạn không hỗ trợ phát video.
        </video>
        <video
          ref={secondPlayerRef}
          className={`local-video-player ${
            secondPlayerIsActive ? 'local-video-player-active' : 'local-video-player-standby'
          }`}
          preload="auto"
          controls={showLibraryControls && secondPlayerIsActive}
          playsInline
          aria-hidden={!secondPlayerIsActive}
        >
          Trình duyệt của bạn không hỗ trợ phát video.
        </video>
        {media?.kind === 'image' ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh từ blob/R2 qua redirect, next/image không tối ưu được.
          <img className="local-image-preview" src={media.objectUrl} alt={media.name} />
        ) : null}
        {isVideoLoading ? (
          <div className="preview-loading" role="status">
            <span className="processing-spinner" aria-hidden="true" />
            Đang tải video…
          </div>
        ) : null}
        {!media && !isTimelineGap ? (
          <div className="preview-empty">
            <span className="preview-empty-icon" aria-hidden="true">
              ▶
            </span>
            <strong>Chọn phương tiện để xem trước</strong>
            <p>Chọn video hoặc ảnh trong thư viện để xem trước.</p>
          </div>
        ) : null}
      </div>

      <div className="preview-footer">
        <span className={playbackError ? 'preview-status-error' : undefined}>
          {playbackError ??
            (media
              ? isPlaying
                ? 'Đang phát dòng thời gian'
                : target?.mode === 'timeline'
                  ? 'Đang xem theo vị trí dòng thời gian'
                  : isVideoMedia
                    ? 'Đang xem video trong thư viện'
                    : 'Đang xem ảnh trong thư viện'
              : 'Không có phương tiện đang chọn')}
        </span>
        <span>16:9</span>
      </div>
    </section>
  );
}

export function LocalVideoEditor() {
  const [editorState, dispatch] = useReducer(editorReducer, initialEditorState);
  const timelineHistory = editorState.timelineHistory;
  const timelineTracks = timelineHistory.present.tracks;
  const selectedClipId = timelineHistory.present.selectedClipId;
  const [libraryMessage, setLibraryMessage] = useState<string | null>(null);
  const [activeDragData, setActiveDragData] = useState<EditorDragData | null>(null);
  const [currentTimelineTime, setCurrentTimelineTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [previewControlMode, setPreviewControlMode] = useState<PreviewControlMode>('library');
  const [previewRequestVersion, setPreviewRequestVersion] = useState(0);
  const [timelineFitRequestVersion, setTimelineFitRequestVersion] = useState(0);
  const filmstripFrameManager = useFilmstripFrameManager();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const firstPreviewPlayerRef = useRef<HTMLVideoElement>(null);
  const secondPreviewPlayerRef = useRef<HTMLVideoElement>(null);
  const previewPlayerRefs = useMemo(
    () => [firstPreviewPlayerRef, secondPreviewPlayerRef] as const,
    [],
  );
  const dndClickReleaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didDndDragRef = useRef(false);
  const processingQueueRef = useRef<LocalMediaItem[]>([]);
  const isProcessingQueueRef = useRef(false);
  const isMountedRef = useRef(true);
  const resourcesRef = useRef(new Map<string, ManagedMediaResource>());
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  const releaseMediaResource = (id: string) => {
    filmstripFrameManager.removeMedia(id);
    const resource = resourcesRef.current.get(id);

    if (resource) {
      resource.abortController.abort();
      URL.revokeObjectURL(resource.objectUrl);

      if (resource.thumbnailUrl) {
        URL.revokeObjectURL(resource.thumbnailUrl);
      }

      resourcesRef.current.delete(id);
    }

    processingQueueRef.current = processingQueueRef.current.filter((item) => item.id !== id);
  };

  const { enqueueUpload, pauseUpload, discardUpload } = useMediaUploads({
    onSessionCreated: (mediaId, assetId) => {
      // Chọn lại tệp đang tải dở: phiên cũ được dùng tiếp nên bỏ mục giữ chỗ nạp từ máy chủ.
      if (assetId !== mediaId) {
        releaseMediaResource(assetId);
        dispatch({ type: 'remove-upload-placeholder', id: assetId });
      }

      dispatch({ type: 'update-media', id: mediaId, changes: { assetId } });
    },
    onUploadChange: (mediaId, upload) => {
      dispatch({ type: 'update-media', id: mediaId, changes: { upload } });
    },
    onUploadCompleted: (mediaId, asset: AssetResponse) => {
      dispatch({
        type: 'update-media',
        id: mediaId,
        changes: {
          assetId: asset.id,
          upload: { status: 'uploaded', progress: 100, errorMessage: null },
        },
      });
    },
  });

  useEffect(() => {
    const resources = resourcesRef.current;
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      processingQueueRef.current = [];

      for (const resource of resources.values()) {
        resource.abortController.abort();
        URL.revokeObjectURL(resource.objectUrl);

        if (resource.thumbnailUrl) {
          URL.revokeObjectURL(resource.thumbnailUrl);
        }
      }

      resources.clear();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (dndClickReleaseTimerRef.current !== null) {
        clearTimeout(dndClickReleaseTimerRef.current);
      }
    };
  }, []);

  const processMediaQueue = () => {
    if (isProcessingQueueRef.current) {
      return;
    }

    isProcessingQueueRef.current = true;

    void (async () => {
      try {
        while (processingQueueRef.current.length > 0 && isMountedRef.current) {
          const item = processingQueueRef.current.shift();

          if (!item) {
            continue;
          }

          const resource = resourcesRef.current.get(item.id);

          if (!resource) {
            continue;
          }

          try {
            const duration = await readLocalVideoDuration(
              resource.objectUrl,
              resource.abortController.signal,
            );

            if (!isMountedRef.current || resourcesRef.current.get(item.id) !== resource) {
              continue;
            }

            dispatch({ type: 'update-media', id: item.id, changes: { duration } });

            const thumbnailBlob = await createLocalVideoThumbnail(
              resource.objectUrl,
              duration,
              resource.abortController.signal,
            );

            if (!isMountedRef.current || resourcesRef.current.get(item.id) !== resource) {
              continue;
            }

            const thumbnailUrl = URL.createObjectURL(thumbnailBlob);
            resource.thumbnailUrl = thumbnailUrl;
            dispatch({
              type: 'update-media',
              id: item.id,
              changes: { thumbnailUrl, status: 'ready', errorMessage: null },
            });
          } catch (error) {
            if (
              !isAbortError(error) &&
              isMountedRef.current &&
              resourcesRef.current.get(item.id) === resource
            ) {
              dispatch({
                type: 'update-media',
                id: item.id,
                changes: {
                  status: 'error',
                  errorMessage:
                    item.file && item.contentType === 'video/quicktime'
                      ? unplayableMovMessage
                      : getLocalMediaErrorMessage(error),
                },
              });
            }
          }
        }
      } finally {
        isProcessingQueueRef.current = false;

        if (processingQueueRef.current.length > 0 && isMountedRef.current) {
          processMediaQueue();
        }
      }
    })();
  };

  const addLibraryAssets = useEffectEvent((assets: AssetResponse[]) => {
    const items = assets.map((asset) => {
      const item = createLibraryMediaItem(asset);

      resourcesRef.current.set(item.id, {
        objectUrl: item.objectUrl,
        thumbnailUrl: null,
        abortController: new AbortController(),
      });

      return item;
    });

    if (items.length === 0) {
      return;
    }

    dispatch({ type: 'add-media', items });
    processingQueueRef.current.push(
      ...items.filter((item) => item.kind === 'video' && item.status === 'processing'),
    );
    processMediaQueue();
  });

  const showLibraryLoadError = useEffectEvent(() => {
    setLibraryMessage(
      'Không tải được thư viện từ máy chủ. Tệp mới vẫn xem được trong trình duyệt nhưng có thể chưa tải lên được.',
    );
  });

  useEffect(() => {
    const controller = new AbortController();

    listAssets(controller.signal)
      .then(({ assets }) => addLibraryAssets(assets))
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) {
          showLibraryLoadError();
        }
      });

    return () => controller.abort();
  }, []);

  const refreshServerMediaUrls = useEffectEvent((assets: AssetResponse[]) => {
    for (const asset of assets) {
      const item = editorState.mediaItems.find((mediaItem) => mediaItem.id === asset.id);

      if (!item || item.file !== null || !asset.contentUrl) {
        continue;
      }

      dispatch({
        type: 'update-media',
        id: item.id,
        changes: {
          objectUrl: asset.previewUrl ?? asset.contentUrl,
          thumbnailUrl:
            asset.kind === 'image' ? asset.contentUrl : (asset.thumbnailUrl ?? item.thumbnailUrl),
        },
      });
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    const timer = setInterval(() => {
      listAssets(controller.signal)
        .then(({ assets }) => refreshServerMediaUrls(assets))
        .catch(() => undefined);
    }, mediaUrlRefreshIntervalMs);

    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, []);

  const hasPendingPreviewProxy = editorState.mediaItems.some(
    (item) => item.file === null && item.proxyStatus === 'pending',
  );

  const applyPreviewProxyUpdates = useEffectEvent((assets: AssetResponse[]) => {
    for (const asset of assets) {
      const item = editorState.mediaItems.find((mediaItem) => mediaItem.id === asset.id);

      if (!item || item.file !== null || item.proxyStatus !== 'pending') {
        continue;
      }

      if (asset.previewUrl) {
        dispatch({
          type: 'update-media',
          id: item.id,
          changes: { objectUrl: asset.previewUrl, proxyStatus: 'ready' },
        });
      } else if (asset.proxyStatus !== 'pending') {
        dispatch({
          type: 'update-media',
          id: item.id,
          changes: { proxyStatus: asset.proxyStatus },
        });
      }
    }
  });

  useEffect(() => {
    if (!hasPendingPreviewProxy) {
      return;
    }

    const controller = new AbortController();
    const timer = setInterval(() => {
      listAssets(controller.signal)
        .then(({ assets }) => applyPreviewProxyUpdates(assets))
        .catch(() => undefined);
    }, previewProxyPollIntervalMs);

    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [hasPendingPreviewProxy]);

  const handleImport = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';

    if (selectedFiles.length === 0) {
      return;
    }

    const acceptedFiles = selectedFiles.flatMap((file) => {
      const contentType = getMediaContentType(file);
      return contentType ? [{ file, contentType }] : [];
    });
    const invalidFileCount = selectedFiles.length - acceptedFiles.length;

    if (acceptedFiles.length === 0) {
      setLibraryMessage(
        `Không có tệp video MP4/MOV hoặc ảnh JPG/PNG/WebP hợp lệ. Đã bỏ qua ${invalidFileCount} tệp.`,
      );
      return;
    }

    const items = acceptedFiles.map<LocalMediaItem>(({ file, contentType }) => {
      const id = crypto.randomUUID();
      const objectUrl = URL.createObjectURL(file);
      const kind = getMediaKind(contentType);

      resourcesRef.current.set(id, {
        objectUrl,
        thumbnailUrl: null,
        abortController: new AbortController(),
      });

      return {
        id,
        kind,
        name: file.name,
        size: file.size,
        contentType,
        file,
        objectUrl,
        duration: null,
        thumbnailUrl: kind === 'image' ? objectUrl : null,
        status: kind === 'image' ? 'ready' : 'processing',
        errorMessage: null,
        assetId: null,
        proxyStatus: null,
        upload: { status: 'queued', progress: 0, errorMessage: null },
      };
    });

    dispatch({ type: 'add-media', items });
    processingQueueRef.current.push(...items.filter((item) => item.kind === 'video'));
    processMediaQueue();

    for (const item of items) {
      if (item.file) {
        enqueueUpload({ mediaId: item.id, file: item.file, contentType: item.contentType });
      }
    }

    const acceptedMessage = `Đã thêm ${items.length} tệp vào thư viện, đang tải lên máy chủ.`;
    setLibraryMessage(
      invalidFileCount > 0
        ? `${acceptedMessage} Đã bỏ qua ${invalidFileCount} tệp không hợp lệ.`
        : acceptedMessage,
    );
  };

  const handleRemove = async (id: string) => {
    const item = editorState.mediaItems.find((mediaItem) => mediaItem.id === id);

    if (!item) {
      return;
    }

    if (getAllTimelineClips(timelineTracks).some((clip) => clip.mediaId === id)) {
      setLibraryMessage('Video này đang được sử dụng trong dòng thời gian.');
      return;
    }

    discardUpload(id);

    if (item.assetId) {
      try {
        await deleteAsset(item.assetId);
      } catch (error) {
        setLibraryMessage(getLocalMediaErrorMessage(error));

        if (item.file && ['queued', 'uploading', 'finalizing'].includes(item.upload.status)) {
          dispatch({
            type: 'update-media',
            id,
            changes: { upload: { ...item.upload, status: 'paused' } },
          });
        }

        return;
      }
    }

    pauseTimelinePlayback();
    setPlaybackError(null);
    releaseMediaResource(id);
    dispatch({ type: 'remove-media', id });
    setLibraryMessage(null);
  };

  const handleResumeUpload = (id: string) => {
    const item = editorState.mediaItems.find((mediaItem) => mediaItem.id === id);

    if (item?.file) {
      enqueueUpload({ mediaId: item.id, file: item.file, contentType: item.contentType });
    }
  };

  const clearDragState = () => {
    setActiveDragData(null);
  };

  const scheduleDndClickRelease = () => {
    if (dndClickReleaseTimerRef.current !== null) {
      clearTimeout(dndClickReleaseTimerRef.current);
    }

    dndClickReleaseTimerRef.current = setTimeout(() => {
      didDndDragRef.current = false;
      dndClickReleaseTimerRef.current = null;
    }, 0);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const dragData = readEditorDragData(event.active.data.current);

    pauseTimelinePlayback();
    setPlaybackError(null);

    if (dndClickReleaseTimerRef.current !== null) {
      clearTimeout(dndClickReleaseTimerRef.current);
      dndClickReleaseTimerRef.current = null;
    }

    didDndDragRef.current = true;
    setActiveDragData(dragData);
  };

  // Chỗ thả do EditorTimeline tính và báo qua onDropMedia/onMoveClip; ở đây chỉ dọn trạng thái kéo.
  const handleDragEnd = () => {
    clearDragState();
    scheduleDndClickRelease();
  };

  const showTimelineEdit = () => {
    setPreviewControlMode('timeline');
    setPreviewRequestVersion((version) => version + 1);
  };

  const handleDropMedia = (mediaId: string, target: TimelineDropTarget) => {
    const media = editorState.mediaItems.find((item) => item.id === mediaId);
    const clip =
      media?.status === 'ready' ? createTimelineClip(media.id, media.kind, media.duration) : null;

    if (!clip) {
      return;
    }

    dispatch({ type: 'add-timeline-clip', clip, target, newTrackId: crypto.randomUUID() });
    setTimelineFitRequestVersion((version) => version + 1);
    showTimelineEdit();
  };

  const handleMoveClip = (clipId: string, target: TimelineDropTarget) => {
    dispatch({ type: 'move-timeline-clip', clipId, target, newTrackId: crypto.randomUUID() });
    showTimelineEdit();
  };

  const handleToggleTrackMute = (trackId: string) => {
    dispatch({ type: 'toggle-track-mute', trackId });
  };

  const handleDragCancel = () => {
    clearDragState();
    scheduleDndClickRelease();
  };

  const playbackSegments = useMemo(() => flattenTimelineTracks(timelineTracks), [timelineTracks]);
  const hasTimelineClips = getAllTimelineClips(timelineTracks).length > 0;
  const timelineDuration = getTimelineTracksDuration(timelineTracks);
  const safeTimelineTime = clampTimelineTime(currentTimelineTime, timelineDuration);
  const mediaDurations = useMemo(
    () => new Map(editorState.mediaItems.map((media) => [media.id, media.duration])),
    [editorState.mediaItems],
  );
  const timelinePosition = useMemo(
    () => getTimelinePositionAtTime(playbackSegments, safeTimelineTime, mediaDurations),
    [playbackSegments, mediaDurations, safeTimelineTime],
  );
  const selectedTimelineClip = selectedClipId
    ? (findTimelineClip(timelineTracks, selectedClipId)?.clip ?? null)
    : null;
  const isTrimTransactionActive = timelineHistory.trimTransactionStart !== null;
  const timelineCutPosition = isTrimTransactionActive
    ? null
    : getTimelineCutTarget(timelineTracks, safeTimelineTime, selectedClipId);
  const canUndoTimeline = timelineHistory.past.length > 0 && !isTrimTransactionActive;
  const canRedoTimeline = timelineHistory.future.length > 0 && !isTrimTransactionActive;
  const libraryMedia =
    editorState.mediaItems.find((item) => item.id === editorState.activeMediaId) ?? null;
  const timelineMedia =
    editorState.mediaItems.find((item) => item.id === timelinePosition?.clip.mediaId) ?? null;
  const previewMedia = previewControlMode === 'timeline' ? timelineMedia : libraryMedia;
  const isTimelineGap = previewControlMode === 'timeline' && timelinePosition?.clip.kind === 'gap';
  const previewSourceTime = useThrottledValue(
    timelinePosition?.sourceTime ?? null,
    trimPreviewSeekIntervalMs,
    isTrimTransactionActive,
  );
  const previewTarget = useMemo<LocalVideoPreviewTarget | null>(() => {
    if (!previewMedia || previewMedia.kind === 'image') {
      return null;
    }

    return {
      mediaId: previewMedia.id,
      objectUrl: previewMedia.objectUrl,
      mode: previewControlMode,
      requestVersion: previewRequestVersion,
      sourceTime: previewControlMode === 'timeline' ? previewSourceTime : null,
    };
  }, [previewControlMode, previewMedia, previewRequestVersion, previewSourceTime]);
  const {
    activePlayerIndex,
    beginTimelineScrub,
    cancelTimelineScrub,
    endTimelineScrub,
    pauseTimelinePlayback,
    playTimeline,
    requestTimelineScrub,
  } = useLocalVideoPreview(previewPlayerRefs, {
    clips: playbackSegments,
    currentTimelineTime: safeTimelineTime,
    isPlaying,
    mediaItems: editorState.mediaItems,
    target: previewTarget,
    onIsPlayingChange: setIsPlaying,
    onPlaybackError: setPlaybackError,
    onTimelineTimeChange: setCurrentTimelineTime,
  });
  const projectPersistence = useProjectPersistence({
    tracks: timelineTracks,
    mediaItems: editorState.mediaItems,
    onProjectLoaded: (tracks) => {
      dispatch({ type: 'load-timeline', tracks });
      setCurrentTimelineTime(0);
      setTimelineFitRequestVersion((version) => version + 1);
    },
  });
  useTimelineAudioLayers({
    tracks: timelineTracks,
    segments: playbackSegments,
    mediaItems: editorState.mediaItems,
    isPlaying,
    timelineTime: safeTimelineTime,
  });

  const handleToggleTimelinePlayback = () => {
    if (isPlaying) {
      pauseTimelinePlayback();
      return;
    }

    if (!hasTimelineClips || isTrimTransactionActive) {
      return;
    }

    setPlaybackError(null);
    setPreviewControlMode('timeline');
    void playTimeline();
  };

  const handleLibrarySelect = (id: string) => {
    if (didDndDragRef.current) {
      return;
    }

    pauseTimelinePlayback();
    setPlaybackError(null);
    dispatch({ type: 'select-media', id });
    setPreviewControlMode('library');
  };

  const handleTimelineSeek = (time: number) => {
    if (didDndDragRef.current) {
      return;
    }

    pauseTimelinePlayback();
    setPlaybackError(null);
    setCurrentTimelineTime(clampTimelineTime(time, timelineDuration));
    setPreviewControlMode('timeline');
    setPreviewRequestVersion((version) => version + 1);
  };

  const handleTimelineScrubStart = () => {
    beginTimelineScrub();
    setPlaybackError(null);
    setPreviewControlMode('timeline');
  };

  const handleTimelineScrubMove = (time: number) => {
    requestTimelineScrub(time);
  };

  const handleTimelineScrubEnd = (time: number) => {
    endTimelineScrub(time);
  };

  const handleTimelineScrubCancel = () => {
    cancelTimelineScrub();
  };

  const handleTimelineClipSelect = (clip: TimelineClip) => {
    if (!didDndDragRef.current) {
      dispatch({ type: 'select-timeline-clip', clip });
    }
  };

  const handleTimelineTrimStart = (clip: TimelineClip) => {
    pauseTimelinePlayback();
    setPlaybackError(null);
    dispatch({ type: 'begin-timeline-trim', clipId: clip.id });
    setPreviewControlMode('timeline');
  };

  const handleTimelineTrimCommit = () => {
    dispatch({ type: 'commit-timeline-trim' });
    setPreviewControlMode('timeline');
    setPreviewRequestVersion((version) => version + 1);
  };

  const handleTimelineTrimCancel = () => {
    dispatch({ type: 'cancel-timeline-trim' });
    setPreviewControlMode('timeline');
    setPreviewRequestVersion((version) => version + 1);
  };

  const handleTimelineClipTrim = (
    clipId: string,
    edge: TimelineTrimEdge,
    requestedSourceTime: number,
    mediaDuration: number,
  ) => {
    const nextTimelineDuration = getTimelineTracksDuration(
      trimTimelineTrackClip(timelineTracks, clipId, edge, requestedSourceTime, mediaDuration),
    );

    dispatch({
      type: 'trim-timeline-clip',
      clipId,
      edge,
      requestedSourceTime,
      mediaDuration,
    });
    setCurrentTimelineTime((time) => clampTimelineTime(time, nextTimelineDuration));
    setPreviewControlMode('timeline');
  };

  const handleSplitAtPlayhead = () => {
    if (!timelineCutPosition) {
      return;
    }

    pauseTimelinePlayback();
    setPlaybackError(null);
    dispatch({
      type: 'split-timeline-clip',
      clipId: timelineCutPosition.clip.id,
      sourceTime: timelineCutPosition.sourceTime,
      leftClipId: crypto.randomUUID(),
      rightClipId: crypto.randomUUID(),
    });
    setPreviewControlMode('timeline');
    setPreviewRequestVersion((version) => version + 1);
  };

  const handleRemoveClipSide = (side: TimelineCutSide) => {
    if (!timelineCutPosition) {
      return;
    }

    pauseTimelinePlayback();
    setPlaybackError(null);
    dispatch({
      type: 'remove-timeline-clip-side',
      clipId: timelineCutPosition.clip.id,
      side,
      sourceTime: timelineCutPosition.sourceTime,
    });

    // Track chính dồn phần còn lại về đầu clip nên playhead đi theo điểm cắt; track phủ giữ nguyên vị trí.
    if (side === 'left' && timelineCutPosition.trackIndex === 0) {
      setCurrentTimelineTime(timelineCutPosition.clip.start);
    }

    setPreviewControlMode('timeline');
    setPreviewRequestVersion((version) => version + 1);
  };

  const handleDeleteSelectedClip = () => {
    if (!selectedTimelineClip) {
      return;
    }

    pauseTimelinePlayback();
    setPlaybackError(null);
    const nextTracks = deleteTimelineTrackClip(timelineTracks, selectedTimelineClip.id);

    dispatch({ type: 'delete-timeline-clip', clipId: selectedTimelineClip.id });
    setCurrentTimelineTime((time) =>
      clampTimelineTime(time, getTimelineTracksDuration(nextTracks)),
    );
    setPreviewControlMode('timeline');
    setPreviewRequestVersion((version) => version + 1);
  };

  const handleUndoTimeline = useCallback(() => {
    const previousSnapshot = timelineHistory.past.at(-1);

    if (!previousSnapshot || timelineHistory.trimTransactionStart) {
      return;
    }

    pauseTimelinePlayback();
    setPlaybackError(null);
    dispatch({ type: 'undo-timeline-edit' });
    setCurrentTimelineTime((time) =>
      clampTimelineTime(time, getTimelineTracksDuration(previousSnapshot.tracks)),
    );
    setPreviewControlMode('timeline');
    setPreviewRequestVersion((version) => version + 1);
  }, [pauseTimelinePlayback, timelineHistory]);

  const handleRedoTimeline = useCallback(() => {
    const nextSnapshot = timelineHistory.future[0];

    if (!nextSnapshot || timelineHistory.trimTransactionStart) {
      return;
    }

    pauseTimelinePlayback();
    setPlaybackError(null);
    dispatch({ type: 'redo-timeline-edit' });
    setCurrentTimelineTime((time) =>
      clampTimelineTime(time, getTimelineTracksDuration(nextSnapshot.tracks)),
    );
    setPreviewControlMode('timeline');
    setPreviewRequestVersion((version) => version + 1);
  }, [pauseTimelinePlayback, timelineHistory]);

  const handleEditorKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || isEditableKeyboardTarget(event.target)) {
      return;
    }

    const key = event.key.toLowerCase();
    const hasPrimaryModifier = event.ctrlKey || event.metaKey;
    const hasAnyModifier = hasPrimaryModifier || event.shiftKey;
    const isUndo = hasPrimaryModifier && key === 'z' && !event.shiftKey;
    const isShiftRedo = hasPrimaryModifier && key === 'z' && event.shiftKey;
    const isWindowsRedo = event.ctrlKey && !event.metaKey && key === 'y' && !event.shiftKey;

    if (isUndo && canUndoTimeline) {
      event.preventDefault();
      handleUndoTimeline();
    } else if ((isShiftRedo || isWindowsRedo) && canRedoTimeline) {
      event.preventDefault();
      handleRedoTimeline();
    } else if (key === ' ' && !hasAnyModifier) {
      // Chặn cả hành vi mặc định để Space không bấm lại nút đang được focus.
      event.preventDefault();

      if (!event.repeat) {
        handleToggleTimelinePlayback();
      }
    } else if (hasPrimaryModifier && key === 'b' && !event.shiftKey) {
      event.preventDefault();
      handleSplitAtPlayhead();
    } else if (hasAnyModifier || !hasTimelineClips) {
      return;
    } else if (key === 'q') {
      event.preventDefault();
      handleRemoveClipSide('left');
    } else if (key === 'w') {
      event.preventDefault();
      handleRemoveClipSide('right');
    } else if ((key === 'delete' || key === 'backspace') && selectedTimelineClip) {
      event.preventDefault();

      if (!isTrimTransactionActive) {
        handleDeleteSelectedClip();
      }
    } else if (key === 'arrowleft' || key === 'arrowright') {
      event.preventDefault();
      const direction = key === 'arrowleft' ? -1 : 1;
      handleTimelineSeek(safeTimelineTime + direction * keyboardFrameStepSeconds);
    }
  });

  const handleEditorKeyUp = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === ' ' && !isEditableKeyboardTarget(event.target)) {
      event.preventDefault();
    }
  });

  useEffect(() => {
    const keyDownListener = (event: KeyboardEvent) => handleEditorKeyDown(event);
    const keyUpListener = (event: KeyboardEvent) => handleEditorKeyUp(event);

    window.addEventListener('keydown', keyDownListener);
    window.addEventListener('keyup', keyUpListener);
    return () => {
      window.removeEventListener('keydown', keyDownListener);
      window.removeEventListener('keyup', keyUpListener);
    };
  }, []);

  return (
    <main className="editor-shell">
      <TopBar>
        <ProjectMenu
          projectId={projectPersistence.projectId}
          projectName={projectPersistence.projectName}
          projects={projectPersistence.projects}
          onCreateProject={() => void projectPersistence.createNewProject()}
          onLoadProjects={projectPersistence.loadProjects}
          onOpenProject={projectPersistence.openProject}
          onRenameProject={projectPersistence.renameProject}
        />
        <ProjectSaveStatus
          state={projectPersistence.saveState}
          onReload={projectPersistence.reloadProject}
          onRetry={projectPersistence.retrySave}
        />
      </TopBar>
      <DndContext
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragCancel={handleDragCancel}
        onDragEnd={handleDragEnd}
      >
        <div className="editor-body">
          <ToolRail />
          <MediaLibrary
            mediaItems={editorState.mediaItems}
            activeMediaId={editorState.activeMediaId}
            libraryMessage={libraryMessage}
            fileInputRef={fileInputRef}
            onImport={handleImport}
            onSelect={handleLibrarySelect}
            onRemove={(id) => void handleRemove(id)}
            onPauseUpload={pauseUpload}
            onResumeUpload={handleResumeUpload}
          />
          <div className="editor-main-column">
            <PreviewWorkspace
              activePlayerIndex={activePlayerIndex}
              firstPlayerRef={firstPreviewPlayerRef}
              isPlaying={isPlaying}
              isTimelineGap={isTimelineGap}
              media={previewMedia}
              playbackError={playbackError}
              secondPlayerRef={secondPreviewPlayerRef}
              target={previewTarget}
            />
            <EditorTimeline
              tracks={timelineTracks}
              mediaItems={editorState.mediaItems}
              selectedClipId={selectedClipId}
              filmstripManager={filmstripFrameManager}
              currentTimelineTime={safeTimelineTime}
              fitRequestVersion={timelineFitRequestVersion}
              canCutAtPlayhead={timelineCutPosition !== null}
              canPlay={hasTimelineClips && !isTrimTransactionActive}
              canDeleteSelectedClip={selectedTimelineClip !== null && !isTrimTransactionActive}
              canRedo={canRedoTimeline}
              canUndo={canUndoTimeline}
              isPlaying={isPlaying}
              onDeleteLeft={() => handleRemoveClipSide('left')}
              onDeleteRight={() => handleRemoveClipSide('right')}
              onDeleteSelectedClip={handleDeleteSelectedClip}
              onDropMedia={handleDropMedia}
              onMoveClip={handleMoveClip}
              onRedo={handleRedoTimeline}
              onSeek={handleTimelineSeek}
              onScrubStart={handleTimelineScrubStart}
              onScrubMove={handleTimelineScrubMove}
              onScrubEnd={handleTimelineScrubEnd}
              onScrubCancel={handleTimelineScrubCancel}
              onSelectClip={handleTimelineClipSelect}
              onSplitAtPlayhead={handleSplitAtPlayhead}
              onTrimCancel={handleTimelineTrimCancel}
              onTrimCommit={handleTimelineTrimCommit}
              onTrimClip={handleTimelineClipTrim}
              onTrimStart={handleTimelineTrimStart}
              onTogglePlayback={handleToggleTimelinePlayback}
              onToggleTrackMute={handleToggleTrackMute}
              onUndo={handleUndoTimeline}
            />
          </div>
        </div>

        <DragOverlay adjustScale={false}>
          <EditorDragOverlay
            dragData={activeDragData}
            mediaItems={editorState.mediaItems}
            timelineClips={getAllTimelineClips(timelineTracks)}
          />
        </DragOverlay>
      </DndContext>
    </main>
  );
}
