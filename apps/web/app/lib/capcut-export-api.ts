import { getApiErrorMessage, getApiUrl, requestApi } from './api-client';

const connectionErrorMessage = 'Không thể kết nối máy chủ để xuất dự án sang CapCut.';

function getExportPath(projectId: string): string {
  return `/api/projects/${encodeURIComponent(projectId)}/export/capcut`;
}

export async function checkCapcutExport(projectId: string): Promise<void> {
  const response = await requestApi(
    `${getExportPath(projectId)}/check`,
    { method: 'GET' },
    connectionErrorMessage,
  );

  if (!response.ok) {
    throw new Error(getApiErrorMessage(response.body) ?? 'Không xuất được dự án sang CapCut.');
  }
}

// Để trình duyệt tự tải tệp ZIP (có thể vài GB) thay vì giữ cả tệp trong bộ nhớ trang.
export function startCapcutDownload(projectId: string): void {
  const link = document.createElement('a');
  link.href = getApiUrl(getExportPath(projectId));
  link.download = '';
  document.body.append(link);
  link.click();
  link.remove();
}
