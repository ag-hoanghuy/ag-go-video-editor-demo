import type { ProjectRenderResponse } from '@ag-go-video-editor/shared';
import { Button, Modal, Progress } from 'antd';
import { useEffect, useState } from 'react';
import { formatMediaDuration, formatMediaFileSize } from '../lib/local-media';
import {
  discardProjectRender,
  getProjectRender,
  isProjectRenderRunning,
  startProjectRenderDownload,
} from '../lib/project-render-api';

const pollIntervalMs = 1000;
// Rớt mạng thoáng qua thì thử lại; lỗi liên tiếp quá số này mới báo hỏng.
const maximumPollFailures = 5;

function getStatusText(render: ProjectRenderResponse): string {
  switch (render.status) {
    case 'preparing':
      return 'Đang tải tệp gốc…';
    case 'rendering':
      return 'Đang dựng video…';
    case 'completed':
      return `Đã xuất xong${render.sizeBytes === null ? '' : ` (${formatMediaFileSize(render.sizeBytes)})`}`;
    case 'cancelled':
      return 'Lượt xuất đã dừng. Hãy xuất lại.';
    case 'failed':
      return render.error ?? 'Xuất video thất bại. Thử xuất lại.';
  }
}

export function ProjectRenderDialog({
  initialRender,
  onClose,
}: {
  initialRender: ProjectRenderResponse;
  onClose: () => void;
}) {
  const [render, setRender] = useState(initialRender);
  const [pollFailures, setPollFailures] = useState(0);
  const [pollError, setPollError] = useState<string | null>(null);
  const isLost = pollFailures >= maximumPollFailures;
  const isRunning = isProjectRenderRunning(render) && !isLost;

  useEffect(() => {
    if (!isRunning) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      getProjectRender(render.id, controller.signal)
        .then((next) => {
          setRender(next);
          setPollFailures(0);
          setPollError(null);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setPollError(error instanceof Error ? error.message : 'Mất kết nối tới máy chủ.');
            setPollFailures((failures) => failures + 1);
          }
        });
    }, pollIntervalMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isRunning, render, pollFailures]);

  // Đóng tab khi đang mở hộp thoại: báo máy chủ dừng/xóa tệp ngay thay vì chờ tự hủy.
  useEffect(() => {
    const discard = () => discardProjectRender(render.id);
    window.addEventListener('pagehide', discard);
    return () => window.removeEventListener('pagehide', discard);
  }, [render.id]);

  const close = () => {
    discardProjectRender(render.id);
    onClose();
  };
  const percent = Math.floor(render.progress * 100);
  const isFailed = isLost || render.status === 'failed' || render.status === 'cancelled';
  const statusText = isLost ? (pollError ?? 'Mất kết nối tới máy chủ.') : getStatusText(render);

  return (
    <Modal
      open
      title="Xuất video MP4"
      width={440}
      centered
      closable={!isRunning}
      maskClosable={false}
      keyboard={!isRunning}
      onCancel={close}
      footer={
        isRunning ? (
          <Button onClick={close}>Hủy xuất</Button>
        ) : (
          <>
            <Button onClick={close}>Đóng</Button>
            {render.status === 'completed' && !isLost ? (
              <Button type="primary" onClick={() => startProjectRenderDownload(render.id)}>
                Tải về
              </Button>
            ) : null}
          </>
        )
      }
    >
      <div className="project-render">
        <span className="project-render-meta">
          {render.width} × {render.height} · {render.fps} fps ·{' '}
          {formatMediaDuration(render.durationSeconds)}
        </span>
        <span className={isFailed ? 'project-render-status is-error' : 'project-render-status'}>
          {statusText}
          {isRunning ? ` ${percent}%` : ''}
        </span>
        <Progress
          percent={percent}
          showInfo={false}
          status={isFailed ? 'exception' : render.status === 'completed' ? 'success' : 'active'}
        />
        {isRunning && pollError ? (
          <span className="project-render-note">Mất kết nối tạm thời, đang thử lại…</span>
        ) : null}
        {render.status === 'completed' && !isLost ? (
          <span className="project-render-note">
            Tệp được giữ trên máy chủ 30 phút để tải lại; đóng hộp thoại sẽ xóa ngay.
          </span>
        ) : null}
      </div>
    </Modal>
  );
}
