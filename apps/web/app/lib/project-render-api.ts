import type {
  ProjectRenderResolution,
  ProjectRenderResponse,
  ProjectRenderStatus,
  StartProjectRenderRequest,
} from '@ag-go-video-editor/shared';
import { getApiErrorMessage, getApiUrl, isRecord, requestApi } from './api-client';

const connectionErrorMessage = 'Không thể kết nối máy chủ để xuất video.';
const renderStatuses: ProjectRenderStatus[] = [
  'queued',
  'preparing',
  'rendering',
  'completed',
  'failed',
  'cancelled',
];

function isProjectRender(value: unknown): value is ProjectRenderResponse {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    renderStatuses.includes(value.status as ProjectRenderStatus) &&
    (value.queuePosition === null || typeof value.queuePosition === 'number') &&
    typeof value.progress === 'number' &&
    typeof value.width === 'number' &&
    typeof value.height === 'number' &&
    typeof value.fps === 'number' &&
    typeof value.durationSeconds === 'number' &&
    typeof value.fileName === 'string' &&
    (value.sizeBytes === null || typeof value.sizeBytes === 'number') &&
    (value.error === null || typeof value.error === 'string')
  );
}

function getRenderPath(renderId: string): string {
  return `/api/project-renders/${encodeURIComponent(renderId)}`;
}

async function readRender(
  path: string,
  options: RequestInit,
  fallbackMessage: string,
): Promise<ProjectRenderResponse> {
  const response = await requestApi(path, options, connectionErrorMessage);

  if (!response.ok) {
    throw new Error(getApiErrorMessage(response.body) ?? fallbackMessage);
  }

  if (!isProjectRender(response.body)) {
    throw new Error('Máy chủ trả về trạng thái xuất video không hợp lệ.');
  }

  return response.body;
}

export function startProjectRender(
  projectId: string,
  resolution: ProjectRenderResolution,
): Promise<ProjectRenderResponse> {
  const request: StartProjectRenderRequest = { resolution };

  return readRender(
    `/api/projects/${encodeURIComponent(projectId)}/render`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
    },
    'Không bắt đầu xuất video được.',
  );
}

export function getProjectRender(
  renderId: string,
  signal?: AbortSignal,
): Promise<ProjectRenderResponse> {
  return readRender(
    getRenderPath(renderId),
    { method: 'GET', signal },
    'Không đọc được tiến độ xuất video.',
  );
}

// keepalive để yêu cầu dọn tệp vẫn gửi được khi người dùng đóng tab ngay sau đó.
export function discardProjectRender(renderId: string): void {
  void fetch(getApiUrl(getRenderPath(renderId)), { method: 'DELETE', keepalive: true }).catch(
    () => undefined,
  );
}

// Để trình duyệt tự tải (và tự tải tiếp khi rớt mạng) thay vì giữ cả video trong bộ nhớ trang.
export function startProjectRenderDownload(renderId: string): void {
  const link = document.createElement('a');
  link.href = getApiUrl(`${getRenderPath(renderId)}/file`);
  link.download = '';
  document.body.append(link);
  link.click();
  link.remove();
}

// Đang chờ trong hàng cũng tính: vẫn phải hỏi tiến độ và cho hủy.
export function isProjectRenderActive(render: ProjectRenderResponse): boolean {
  return (
    render.status === 'queued' || render.status === 'preparing' || render.status === 'rendering'
  );
}
