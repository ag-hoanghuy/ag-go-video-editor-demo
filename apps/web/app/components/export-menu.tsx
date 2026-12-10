import type { ProjectCanvas } from '@ag-go-video-editor/shared';
import { App, Button, Dropdown } from 'antd';
import { Upload } from 'lucide-react';
import { useState } from 'react';
import {
  checkProjectExport,
  projectExportLabels,
  startProjectDownload,
  type ProjectExportTarget,
} from '../lib/project-export-api';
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
  hasAudioEdits,
  canvas,
  durationSeconds,
  onSave,
}: {
  projectId: string | null;
  hasClips: boolean;
  // Có nhạc hoặc clip đã chỉnh âm lượng/fade: gói CapCut/Premiere chưa mang theo được.
  hasAudioEdits: boolean;
  canvas: ProjectCanvas;
  durationSeconds: number;
  onSave: () => Promise<boolean>;
}) {
  const { message, modal } = App.useApp();

  const confirmMissingAudio = (target: ProjectExportTarget) =>
    new Promise<boolean>((resolve) => {
      const label = projectExportLabels[target];

      void modal.confirm({
        title: `Xuất sang ${label} chưa kèm nhạc, âm lượng và fade`,
        content: `Track âm thanh, âm lượng và fade của từng clip chưa được xuất sang ${label}. Video, ảnh, chữ và tiếng gốc của video vẫn được xuất như hiện tại.`,
        okText: 'Vẫn xuất',
        cancelText: 'Hủy',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  const [isPreparing, setIsPreparing] = useState(false);
  const [isVideoExportOpen, setIsVideoExportOpen] = useState(false);

  const exportProject = async (key: string) => {
    if (!projectId) {
      return;
    }

    // Video MP4 mở hộp thoại chọn độ phân giải trước; hộp thoại tự lưu rồi mới gửi yêu cầu dựng.
    if (key === videoExportKey) {
      setIsVideoExportOpen(true);
      return;
    }

    setIsPreparing(true);

    try {
      // Máy chủ dựng gói từ bản đã lưu nên phải lưu xong thay đổi mới nhất trước.
      if (!(await onSave())) {
        void message.error('Cần lưu dự án xong trước khi xuất.');
        return;
      }

      const target = key as ProjectExportTarget;

      if (hasAudioEdits && !(await confirmMissingAudio(target))) {
        return;
      }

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
      {isVideoExportOpen && projectId ? (
        <ProjectRenderDialog
          projectId={projectId}
          canvas={canvas}
          durationSeconds={durationSeconds}
          onSave={onSave}
          onClose={() => setIsVideoExportOpen(false)}
        />
      ) : null}
    </>
  );
}
