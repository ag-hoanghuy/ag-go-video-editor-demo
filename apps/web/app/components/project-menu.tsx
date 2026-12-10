import type { ProjectSummary } from '@ag-go-video-editor/shared';
import { Button, Input, Popover } from 'antd';
import { ChevronDown, CloudAlert, CloudCheck, CloudUpload, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ProjectSaveState } from '../hooks/use-project-persistence';

interface ProjectMenuProps {
  projectId: string | null;
  projectName: string;
  projects: ProjectSummary[] | null;
  onCreateProject: () => void;
  onLoadProjects: () => void;
  onOpenProject: (projectId: string) => void;
  onRenameProject: (name: string) => void;
}

const pad = (value: number) => String(value).padStart(2, '0');

// Intl của vi-VN đặt giờ trước và nối ngày bằng gạch; viết tay cho dạng quen thuộc "09/12 17:09".
function formatProjectUpdatedAt(value: string): string {
  const date = new Date(value);
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const savedTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
});

export function ProjectMenu({
  projectId,
  projectName,
  projects,
  onCreateProject,
  onLoadProjects,
  onOpenProject,
  onRenameProject,
}: ProjectMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [draftName, setDraftName] = useState(projectName);

  const changeOpen = (open: boolean) => {
    if (open) {
      setDraftName(projectName);
      onLoadProjects();
    }

    setIsOpen(open);
  };

  // Đổi tên ngay khi gõ: đóng menu bằng Escape hoặc bấm ra ngoài cũng không mất tên mới.
  const changeName = (name: string) => {
    setDraftName(name);
    onRenameProject(name);
  };

  const closeOnSubmit = (event: FormEvent) => {
    event.preventDefault();
    setIsOpen(false);
  };

  const panel = (
    <div className="project-menu-panel" role="dialog" aria-label="Dự án">
      <form className="project-menu-rename" onSubmit={closeOnSubmit}>
        <label htmlFor="project-name-input">Tên dự án</label>
        <Input
          id="project-name-input"
          value={draftName}
          maxLength={120}
          onChange={(event) => changeName(event.currentTarget.value)}
        />
      </form>

      <div className="project-menu-list-heading">Dự án gần đây</div>
      {projects === null ? (
        <p className="project-menu-empty">Đang tải danh sách…</p>
      ) : projects.length === 0 ? (
        <p className="project-menu-empty">Chưa có dự án nào khác.</p>
      ) : (
        <ul className="project-menu-list">
          {projects.map((project) => (
            <li key={project.id}>
              <button
                className={project.id === projectId ? 'project-menu-item-current' : undefined}
                type="button"
                aria-current={project.id === projectId ? 'true' : undefined}
                onClick={() => onOpenProject(project.id)}
              >
                <strong>{project.name}</strong>
                <span>{formatProjectUpdatedAt(project.updatedAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Button
        className="project-menu-create"
        type="dashed"
        block
        icon={<Plus size={14} />}
        onClick={onCreateProject}
      >
        Tạo dự án mới
      </Button>
    </div>
  );

  return (
    <Popover
      content={panel}
      trigger="click"
      placement="bottomLeft"
      arrow={false}
      open={isOpen && projectId !== null}
      onOpenChange={changeOpen}
    >
      <Button
        className="project-title"
        type="text"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        disabled={!projectId}
      >
        <span className="project-title-name">{projectName}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </Button>
    </Popover>
  );
}

export function ProjectSaveStatus({
  state,
  onReload,
  onRetry,
}: {
  state: ProjectSaveState;
  onReload: () => void;
  onRetry: () => void;
}) {
  const label =
    state.kind === 'loading'
      ? 'Đang mở dự án…'
      : state.kind === 'saving'
        ? 'Đang lưu…'
        : state.kind === 'waiting-upload'
          ? 'Chờ tải lên xong để lưu'
          : state.kind === 'saved'
            ? state.savedAt
              ? `Đã lưu lúc ${savedTimeFormatter.format(state.savedAt)}`
              : 'Đã lưu'
            : state.message;
  const Icon =
    state.kind === 'saved'
      ? CloudCheck
      : state.kind === 'error' || state.kind === 'conflict' || state.kind === 'unavailable'
        ? CloudAlert
        : CloudUpload;

  return (
    <div
      className={`project-save-status project-save-status-${state.kind}`}
      role="status"
      title={label}
    >
      <Icon size={16} aria-hidden="true" />
      <span className="project-save-status-label">{label}</span>
      {state.kind === 'error' ? (
        <Button size="small" onClick={onRetry}>
          Thử lại
        </Button>
      ) : null}
      {state.kind === 'conflict' ? (
        <Button size="small" onClick={onReload}>
          Tải lại
        </Button>
      ) : null}
    </div>
  );
}
