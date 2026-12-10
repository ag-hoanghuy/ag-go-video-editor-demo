import type { ProjectRenderResponse } from '@ag-go-video-editor/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getProjectRender, isProjectRenderRunning, startProjectRender } from './project-render-api';

const render: ProjectRenderResponse = {
  id: 'render-1',
  status: 'rendering',
  progress: 0.42,
  width: 1920,
  height: 1080,
  fps: 30,
  durationSeconds: 12.5,
  fileName: 'Phim-5cbf2d54.mp4',
  sizeBytes: null,
  error: null,
};

function respond(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('project-render-api', () => {
  it('bắt đầu xuất bằng POST và đọc trạng thái trả về', async () => {
    const fetchMock = respond(201, render);

    await expect(startProjectRender('project 1')).resolves.toEqual(render);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3001/api/projects/project%201/render',
      { method: 'POST' },
    );
  });

  it('hiện thông báo lỗi tiếng Việt của máy chủ', async () => {
    respond(409, { message: 'Máy chủ đang xuất một video khác. Thử lại sau ít phút.' });

    await expect(startProjectRender('project-1')).rejects.toThrow(
      'Máy chủ đang xuất một video khác. Thử lại sau ít phút.',
    );
  });

  it('từ chối phản hồi sai định dạng', async () => {
    respond(200, { ...render, status: 'unknown' });

    await expect(getProjectRender('render-1')).rejects.toThrow(/không hợp lệ/);
  });

  it('chỉ chuẩn bị và đang dựng mới tính là đang chạy', () => {
    expect(isProjectRenderRunning(render)).toBe(true);
    expect(isProjectRenderRunning({ ...render, status: 'preparing' })).toBe(true);
    expect(isProjectRenderRunning({ ...render, status: 'completed' })).toBe(false);
    expect(isProjectRenderRunning({ ...render, status: 'failed' })).toBe(false);
  });
});
