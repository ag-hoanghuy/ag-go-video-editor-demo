import { App, Button, Dropdown } from 'antd';
import { Upload } from 'lucide-react';
import { useState } from 'react';
import {
  checkProjectExport,
  projectExportLabels,
  startProjectDownload,
  type ProjectExportTarget,
} from '../lib/project-export-api';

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

  const exportProject = async (target: ProjectExportTarget) => {
    if (!projectId) {
      return;
    }

    setIsPreparing(true);

    try {
      // Máy chủ dựng gói từ bản đã lưu nên phải lưu xong thay đổi mới nhất trước.
      if (!(await onSave())) {
        void message.error('Cần lưu dự án xong trước khi xuất.');
        return;
      }

      await checkProjectExport(projectId, target);
      startProjectDownload(projectId, target);
    } catch (error) {
      void message.error(
        error instanceof Error
          ? error.message
          : `Không xuất được dự án sang ${projectExportLabels[target]}.`,
      );
    } finally {
      setIsPreparing(false);
    }
  };

  return (
    <Dropdown
      trigger={['click']}
      disabled={!projectId || !hasClips || isPreparing}
      placement="bottomRight"
      menu={{
        items: exportTargets.map((target) => ({
          key: target,
          label: (
            <span className="export-menu-item">
              <strong>{projectExportLabels[target]}</strong>
              <span>{exportDescriptions[target]}</span>
            </span>
          ),
        })),
        onClick: ({ key }) => void exportProject(key as ProjectExportTarget),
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
  );
}
