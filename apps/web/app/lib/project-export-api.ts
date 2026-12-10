import { getApiErrorMessage, getApiUrl, requestApi } from './api-client';

export type ProjectExportTarget = 'capcut' | 'premiere';

export const projectExportLabels: Record<ProjectExportTarget, string> = {
  capcut: 'CapCut',
  premiere: 'Premiere',
};

function getExportPath(projectId: string, target: ProjectExportTarget): string {
  return `/api/projects/${encodeURIComponent(projectId)}/export/${target}`;
}

export async function checkProjectExport(
  projectId: string,
  target: ProjectExportTarget,
): Promise<void> {
  const label = projectExportLabels[target];
  const response = await requestApi(
    `${getExportPath(projectId, target)}/check`,
    { method: 'GET' },
    `Không thể kết nối máy chủ để xuất dự án sang ${label}.`,
  );

  if (!response.ok) {
    throw new Error(getApiErrorMessage(response.body) ?? `Không xuất được dự án sang ${label}.`);
  }
}

// Để trình duyệt tự tải tệp ZIP (có thể vài GB) thay vì giữ cả tệp trong bộ nhớ trang.
export function startProjectDownload(projectId: string, target: ProjectExportTarget): void {
  const link = document.createElement('a');
  link.href = getApiUrl(getExportPath(projectId, target));
  link.download = '';
  document.body.append(link);
  link.click();
  link.remove();
}
