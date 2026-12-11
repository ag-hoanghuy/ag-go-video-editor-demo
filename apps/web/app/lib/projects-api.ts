import type {
  CreateProjectRequest,
  ListProjectsResponse,
  ProjectResponse,
  ProjectSummary,
  ProjectTimeline,
  SaveProjectRequest,
} from '@ag-go-video-editor/shared';
import { getApiErrorMessage, isRecord, requestApi } from './api-client';

const connectionErrorMessage = 'Không thể kết nối máy chủ để mở hoặc lưu dự án.';

// Dự án đã được lưu ở tab/máy khác; client không được tự ghi đè.
export class ProjectConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectConflictError';
  }
}

export class ProjectNotFoundError extends Error {
  constructor() {
    super('Không tìm thấy dự án.');
    this.name = 'ProjectNotFoundError';
  }
}

function isProjectSummary(value: unknown): value is ProjectSummary {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.version === 'number' &&
    typeof value.updatedAt === 'string'
  );
}

function isOptionalNumber(value: unknown): boolean {
  return value === undefined || typeof value === 'number';
}

function isOptionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean';
}

function isOptionalTransform(value: unknown): boolean {
  return (
    value === undefined ||
    (isRecord(value) &&
      typeof value.scale === 'number' &&
      typeof value.x === 'number' &&
      typeof value.y === 'number' &&
      isOptionalNumber(value.rotation) &&
      isOptionalBoolean(value.flipX) &&
      isOptionalBoolean(value.flipY) &&
      isOptionalNumber(value.opacity))
  );
}

function isProjectClip(clip: unknown): boolean {
  if (
    !isRecord(clip) ||
    typeof clip.id !== 'string' ||
    typeof clip.start !== 'number' ||
    typeof clip.trimStart !== 'number' ||
    typeof clip.trimEnd !== 'number' ||
    !isOptionalTransform(clip.transform) ||
    !isOptionalNumber(clip.volume) ||
    !isOptionalNumber(clip.fadeIn) ||
    !isOptionalNumber(clip.fadeOut)
  ) {
    return false;
  }

  // Clip chữ không có tệp; video/ảnh/âm thanh phải trỏ tới asset.
  return clip.kind === 'text'
    ? isRecord(clip.text) && typeof clip.text.content === 'string'
    : (clip.kind === 'video' || clip.kind === 'image' || clip.kind === 'audio') &&
        typeof clip.assetId === 'string';
}

function isProjectTimeline(value: unknown): value is ProjectTimeline {
  return (
    isRecord(value) &&
    (value.canvas === undefined ||
      (isRecord(value.canvas) &&
        typeof value.canvas.width === 'number' &&
        typeof value.canvas.height === 'number')) &&
    (value.background === undefined || typeof value.background === 'string') &&
    Array.isArray(value.tracks) &&
    value.tracks.every(
      (track) =>
        isRecord(track) &&
        typeof track.id === 'string' &&
        (track.kind === undefined || track.kind === 'audio') &&
        typeof track.muted === 'boolean' &&
        Array.isArray(track.clips) &&
        track.clips.every(isProjectClip),
    )
  );
}

function isProjectResponse(value: unknown): value is ProjectResponse {
  return isProjectSummary(value) && isRecord(value) && isProjectTimeline(value.timeline);
}

async function requestProject(
  path: string,
  options: RequestInit,
  failureMessage: string,
): Promise<ProjectResponse> {
  const response = await requestApi(path, options, connectionErrorMessage);
  const apiMessage = response.status < 500 ? getApiErrorMessage(response.body) : null;

  if (response.status === 409) {
    throw new ProjectConflictError(apiMessage ?? failureMessage);
  }

  if (response.status === 404) {
    throw new ProjectNotFoundError();
  }

  if (!response.ok || !isProjectResponse(response.body)) {
    throw new Error(apiMessage ?? failureMessage);
  }

  return response.body;
}

export async function listProjects(signal?: AbortSignal): Promise<ProjectSummary[]> {
  const response = await requestApi('/api/projects', { signal }, connectionErrorMessage);
  const body = response.body as ListProjectsResponse | null;

  if (!response.ok || !isRecord(body) || !Array.isArray(body.projects)) {
    throw new Error('Không tải được danh sách dự án.');
  }

  return body.projects.filter(isProjectSummary);
}

export function createProject(request: CreateProjectRequest = {}): Promise<ProjectResponse> {
  return requestProject(
    '/api/projects',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    },
    'Không tạo được dự án mới.',
  );
}

export function getProject(projectId: string, signal?: AbortSignal): Promise<ProjectResponse> {
  return requestProject(
    `/api/projects/${encodeURIComponent(projectId)}`,
    { signal },
    'Không mở được dự án.',
  );
}

export function saveProject(
  projectId: string,
  request: SaveProjectRequest,
): Promise<ProjectResponse> {
  return requestProject(
    `/api/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    },
    'Không lưu được dự án.',
  );
}
