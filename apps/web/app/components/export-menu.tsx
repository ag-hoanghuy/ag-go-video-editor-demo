import type { ProjectRenderResponse } from '@ag-go-video-editor/shared';
import { App, Button, Dropdown } from 'antd';
import { Upload } from 'lucide-react';
import { useState } from 'react';
import {
  checkProjectExport,
  projectExportLabels,
  startProjectDownload,
  type ProjectExportTarget,
} from '../lib/project-export-api';
import { startProjectRender } from '../lib/project-render-api';
import { ProjectRenderDialog } from './project-render-dialog';

const videoExportKey = 'mp4';

const exportDescriptions: Record<ProjectExportTarget, string> = {
  capcut: 'Gói ZIP mở bằng CapCut trên máy tính Windows',
  premiere: 'Gói ZIP kèm tệp XML, mở bằng File > Import trong Premiere Pro',
};

const exportTargets: ProjectExportTarget[] = ['capcut', 'premiere'];

export function ExportMenu({
  projectId,
  hasClips,
  onSave,
}: {
  projectId: string | null;
  hasClips: boolean;
  onSave: () => Promise<boolean>;
}) {
  const { message } = App.useApp();
  const [isPreparing, setIsPreparing] = useState(false);
  const [render, setRender] = useState<ProjectRenderResponse | null>(null);

  const exportProject = async (key: string) => {
    if (!projectId) {
      return;
    }

    setIsPreparing(true);

    try {
      // Máy chủ dựng từ bản đã lưu nên phải lưu xong thay đổi mới nhất trước.
      if (!(await onSave())) {
        void message.error('Cần lưu dự án xong trước khi xuất.');
        return;
      }

      if (key === videoExportKey) {
        setRender(await startProjectRender(projectId));
        return;
      }

      const target = key as ProjectExportTarget;
      await checkProjectExport(projectId, target);
      startProjectDownload(projectId, target);
    } catch (error) {
      void message.error(error instanceof Error ? error.message : 'Không xuất được dự án.');
    } finally {
      setIsPreparing(false);
    }
  };

  return (
    <>
      <Dropdown
        trigger={['click']}
        disabled={!projectId || !hasClips || isPreparing}
        placement="bottomRight"
        menu={{
          items: [
            {
              key: videoExportKey,
              label: (
                <span className="export-menu-item">
                  <strong>Video MP4</strong>
                  <span>Dựng cả timeline thành tệp video tải về máy</span>
                </span>
              ),
            },
            { type: 'divider' },
            ...exportTargets.map((target) => ({
              key: target,
              label: (
                <span className="export-menu-item">
                  <strong>{projectExportLabels[target]}</strong>
                  <span>{exportDescriptions[target]}</span>
                </span>
              ),
            })),
          ],
          onClick: ({ key }) => void exportProject(key),
        }}
      >
        <Button
          className="export-button"
          icon={<Upload size={16} />}
          loading={isPreparing}
          disabled={!projectId || !hasClips}
          title={hasClips ? 'Xuất bản dựng' : 'Thêm clip vào timeline để xuất'}
        >
          {isPreparing ? 'Đang chuẩn bị…' : 'Xuất'}
        </Button>
      </Dropdown>
      {render ? (
        <ProjectRenderDialog
          key={render.id}
          initialRender={render}
          onClose={() => setRender(null)}
        />
      ) : null}
    </>
  );
}
