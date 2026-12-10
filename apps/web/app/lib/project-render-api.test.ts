import type { ProjectRenderResponse } from '@ag-go-video-editor/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getProjectRender, isProjectRenderActive, startProjectRender } from './project-render-api';

const render: ProjectRenderResponse = {
  id: 'render-1',
  status: 'rendering',
  queuePosition: null,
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
  it('bắt đầu xuất bằng POST kèm độ phân giải và đọc trạng thái trả về', async () => {
    const queued = { ...render, status: 'queued', queuePosition: 2, progress: 0 };
    const fetchMock = respond(201, queued);

    await expect(startProjectRender('project 1', 720)).resolves.toEqual(queued);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3001/api/projects/project%201/render',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ resolution: 720 }),
      },
    );
  });

  it('hiện thông báo lỗi tiếng Việt của máy chủ', async () => {
    respond(409, { message: 'Hàng đợi xuất video đang đầy (10 lượt). Thử lại sau ít phút.' });

    await expect(startProjectRender('project-1', 1080)).rejects.toThrow(
      'Hàng đợi xuất video đang đầy (10 lượt). Thử lại sau ít phút.',
    );
  });

  it('từ chối phản hồi sai định dạng', async () => {
    respond(200, { ...render, status: 'unknown' });

    await expect(getProjectRender('render-1')).rejects.toThrow(/không hợp lệ/);
  });

  it('đang chờ, chuẩn bị và đang dựng mới tính là còn chạy', () => {
    expect(isProjectRenderActive(render)).toBe(true);
    expect(isProjectRenderActive({ ...render, status: 'queued', queuePosition: 1 })).toBe(true);
    expect(isProjectRenderActive({ ...render, status: 'preparing' })).toBe(true);
    expect(isProjectRenderActive({ ...render, status: 'completed' })).toBe(false);
    expect(isProjectRenderActive({ ...render, status: 'cancelled' })).toBe(false);
  });
});
