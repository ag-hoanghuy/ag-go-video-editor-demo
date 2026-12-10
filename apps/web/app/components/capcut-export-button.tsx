import { useState } from 'react';
import { checkCapcutExport, startCapcutDownload } from '../lib/capcut-export-api';

type ExportState = { kind: 'idle' } | { kind: 'preparing' } | { kind: 'error'; message: string };

export function CapcutExportButton({
  projectId,
  hasClips,
  onSave,
}: {
  projectId: string | null;
  hasClips: boolean;
  onSave: () => Promise<boolean>;
}) {
  const [state, setState] = useState<ExportState>({ kind: 'idle' });
  const isPreparing = state.kind === 'preparing';

  const handleExport = async () => {
    if (!projectId) {
      return;
    }

    setState({ kind: 'preparing' });

    // Máy chủ dựng gói từ bản đã lưu nên phải lưu xong thay đổi mới nhất trước.
    if (!(await onSave())) {
      setState({ kind: 'error', message: 'Cần lưu dự án xong trước khi xuất.' });
      return;
    }

    try {
      await checkCapcutExport(projectId);
      startCapcutDownload(projectId);
      setState({ kind: 'idle' });
    } catch (error) {
      setState({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Không xuất được dự án sang CapCut.',
      });
    }
  };

  return (
    <div className="capcut-export">
      {state.kind === 'error' ? (
        <span className="capcut-export-error" role="alert" title={state.message}>
          {state.message}
        </span>
      ) : null}
      <button
        className="capcut-export-button"
        type="button"
        disabled={!projectId || !hasClips || isPreparing}
        title={
          hasClips
            ? 'Tải gói ZIP để mở dự án trong CapCut (máy tính Windows)'
            : 'Thêm clip vào timeline để xuất'
        }
        onClick={() => void handleExport()}
      >
        {isPreparing ? 'Đang chuẩn bị…' : 'Xuất CapCut'}
      </button>
    </div>
  );
}
