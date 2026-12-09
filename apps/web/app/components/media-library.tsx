import { useDraggable } from '@dnd-kit/core';
import type { ChangeEvent, RefObject } from 'react';
import { getMediaDndId, type EditorDragData } from '../lib/editor-dnd';
import {
  formatMediaDuration,
  formatMediaFileSize,
  mediaFileAccept,
  type LocalMediaItem,
  type LocalMediaStatus,
} from '../lib/local-media';

interface MediaLibraryProps {
  mediaItems: LocalMediaItem[];
  activeMediaId: string | null;
  libraryMessage: string | null;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onImport: (event: ChangeEvent<HTMLInputElement>) => void;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onPauseUpload: (id: string) => void;
  onResumeUpload: (id: string) => void;
}

interface MediaStatusView {
  label: string;
  tone: LocalMediaStatus;
}

const mediaStatusLabels: Record<LocalMediaStatus, string> = {
  processing: 'Đang xử lý',
  ready: 'Sẵn sàng',
  error: 'Lỗi ảnh xem trước',
};

function isMediaDraggable(item: LocalMediaItem): boolean {
  if (item.status !== 'ready') {
    return false;
  }

  return item.kind === 'image' || (item.duration !== null && item.duration > 0);
}

function getMediaStatusView(item: LocalMediaItem): MediaStatusView {
  const { status, progress } = item.upload;

  switch (status) {
    case 'queued':
      return { label: 'Chờ tải lên', tone: 'processing' };
    case 'uploading':
      return { label: `Đang tải lên ${progress}%`, tone: 'processing' };
    case 'finalizing':
      return { label: 'Đang kiểm tra tệp', tone: 'processing' };
    case 'paused':
      return { label: `Đã dừng ở ${progress}%`, tone: 'processing' };
    case 'failed':
      return { label: 'Tải lên lỗi', tone: 'error' };
    case 'interrupted':
      return { label: 'Tải lên dở', tone: 'error' };
    case 'uploaded':
      return { label: mediaStatusLabels[item.status], tone: item.status };
  }
}

function MediaThumbnail({ item }: { item: LocalMediaItem }) {
  return (
    <div className="media-thumbnail">
      {item.thumbnailUrl ? (
        <div
          className="media-thumbnail-image"
          role="img"
          aria-label={`Ảnh xem trước của ${item.name}`}
          style={{ backgroundImage: `url(${item.thumbnailUrl})` }}
        />
      ) : (
        <div className="media-thumbnail-placeholder" aria-hidden="true">
          {item.status === 'processing' ? <span className="processing-spinner" /> : <span>▶</span>}
        </div>
      )}
      <span className="media-duration-badge">
        {item.kind === 'image' ? 'Ảnh' : formatMediaDuration(item.duration)}
      </span>
    </div>
  );
}

function MediaUploadControls({
  item,
  onPauseUpload,
  onResumeUpload,
}: {
  item: LocalMediaItem;
  onPauseUpload: (id: string) => void;
  onResumeUpload: (id: string) => void;
}) {
  const { status, progress } = item.upload;
  const isTransferring = status === 'queued' || status === 'uploading';
  const canResume = item.file !== null && (status === 'paused' || status === 'failed');

  if (!isTransferring && status !== 'finalizing' && !canResume) {
    return null;
  }

  return (
    <div className="media-upload-row">
      <div
        className="media-upload-progress"
        role="progressbar"
        aria-label={`Tiến độ tải lên ${item.name}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <span style={{ width: `${progress}%` }} />
      </div>
      {isTransferring ? (
        <button
          className="media-upload-action"
          type="button"
          onClick={() => onPauseUpload(item.id)}
        >
          Dừng
        </button>
      ) : null}
      {canResume ? (
        <button
          className="media-upload-action"
          type="button"
          onClick={() => onResumeUpload(item.id)}
        >
          {status === 'paused' ? 'Tiếp tục' : 'Thử lại'}
        </button>
      ) : null}
    </div>
  );
}

function MediaLibraryItem({
  item,
  isActive,
  onSelect,
  onRemove,
  onPauseUpload,
  onResumeUpload,
}: {
  item: LocalMediaItem;
  isActive: boolean;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onPauseUpload: (id: string) => void;
  onResumeUpload: (id: string) => void;
}) {
  const canDrag = isMediaDraggable(item);
  const dragData = { type: 'media', mediaId: item.id } satisfies EditorDragData;
  const { attributes, isDragging, listeners, setNodeRef } = useDraggable({
    id: getMediaDndId(item.id),
    data: dragData,
    disabled: !canDrag,
  });
  const statusView = getMediaStatusView(item);
  const message = item.upload.errorMessage ?? item.errorMessage;

  return (
    <li
      ref={setNodeRef}
      className={`media-item${isActive ? ' media-item-active' : ''}${
        canDrag ? ' media-item-draggable' : ''
      }${isDragging ? ' media-item-dragging' : ''}`}
    >
      <button
        className="media-item-select"
        type="button"
        onClick={() => onSelect(item.id)}
        {...attributes}
        {...listeners}
      >
        <MediaThumbnail item={item} />
        <span className="media-item-details">
          <strong title={item.name}>{item.name}</strong>
          <span>{formatMediaFileSize(item.size)}</span>
          <span className={`media-item-status media-item-status-${statusView.tone}`}>
            <i aria-hidden="true" />
            {statusView.label}
          </span>
          {message ? <small>{message}</small> : null}
        </span>
      </button>
      <MediaUploadControls
        item={item}
        onPauseUpload={onPauseUpload}
        onResumeUpload={onResumeUpload}
      />
      <button
        className="media-remove-button"
        type="button"
        aria-label={`Xóa ${item.name}`}
        title="Xóa khỏi thư viện"
        onClick={() => onRemove(item.id)}
      >
        ×
      </button>
    </li>
  );
}

export function MediaLibrary({
  mediaItems,
  activeMediaId,
  libraryMessage,
  fileInputRef,
  onImport,
  onSelect,
  onRemove,
  onPauseUpload,
  onResumeUpload,
}: MediaLibraryProps) {
  return (
    <aside className="media-library" aria-label="Thư viện phương tiện">
      <div className="panel-heading">
        <div>
          <span className="panel-kicker">Thư viện</span>
          <h1>Phương tiện</h1>
        </div>
        <span className="media-count">{mediaItems.length}</span>
      </div>

      <input
        ref={fileInputRef}
        className="visually-hidden"
        type="file"
        accept={mediaFileAccept}
        multiple
        onChange={onImport}
      />
      <button
        className="import-media-button"
        type="button"
        onClick={() => fileInputRef.current?.click()}
      >
        <span aria-hidden="true">＋</span>
        Nhập video hoặc ảnh
      </button>
      <p className="media-library-hint">
        Kéo video hoặc ảnh sẵn sàng xuống dòng thời gian. Tệp được tải lên kho lưu trữ của máy chủ.
      </p>

      {libraryMessage ? (
        <p className="import-message" role="status">
          {libraryMessage}
        </p>
      ) : null}

      {mediaItems.length > 0 ? (
        <ul className="media-list">
          {mediaItems.map((item) => (
            <MediaLibraryItem
              key={item.id}
              item={item}
              isActive={item.id === activeMediaId}
              onSelect={onSelect}
              onRemove={onRemove}
              onPauseUpload={onPauseUpload}
              onResumeUpload={onResumeUpload}
            />
          ))}
        </ul>
      ) : (
        <div className="media-library-empty">
          <span aria-hidden="true">▧</span>
          <strong>Chưa có phương tiện</strong>
          <p>Nhập video MP4/MOV hoặc ảnh JPG/PNG/WebP để bắt đầu.</p>
        </div>
      )}
    </aside>
  );
}
