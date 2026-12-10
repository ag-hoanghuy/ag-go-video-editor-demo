import { App, Button, Dropdown } from 'antd';
import { Upload } from 'lucide-react';
import { useState } from 'react';
import { checkCapcutExport, startCapcutDownload } from '../lib/capcut-export-api';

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

  const exportToCapcut = async () => {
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

      await checkCapcutExport(projectId);
      startCapcutDownload(projectId);
    } catch (error) {
      void message.error(
        error instanceof Error ? error.message : 'Không xuất được dự án sang CapCut.',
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
        items: [
          {
            key: 'capcut',
            label: (
              <span className="export-menu-item">
                <strong>CapCut</strong>
                <span>Gói ZIP mở bằng CapCut trên máy tính Windows</span>
              </span>
            ),
          },
        ],
        onClick: () => void exportToCapcut(),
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
