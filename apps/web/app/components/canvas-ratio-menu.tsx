import type { ProjectCanvas } from '@ag-go-video-editor/shared';
import { Button, Dropdown, type MenuProps } from 'antd';
import { Check } from 'lucide-react';
import { canvasPresets, findCanvasPreset, isSameCanvas, type CanvasPreset } from '../lib/canvas';

const originalKey = 'original';
const shapeBox = { width: 20, height: 16 };

// Hình chữ nhật nhỏ đúng tỉ lệ khung để nhìn là biết ngang hay dọc.
function RatioShape({ canvas, isOriginal }: { canvas: ProjectCanvas; isOriginal?: boolean }) {
  const scale = Math.min(shapeBox.width / canvas.width, shapeBox.height / canvas.height);

  return (
    <span className="ratio-shape-box" aria-hidden="true">
      <span
        className={`ratio-shape${isOriginal ? ' ratio-shape-original' : ''}`}
        style={{ width: canvas.width * scale, height: canvas.height * scale }}
      />
    </span>
  );
}

function RatioLabel({ title, description }: { title: string; description: string }) {
  return (
    <span className="ratio-menu-label">
      <strong>{title}</strong>
      <span>{description}</span>
    </span>
  );
}

export function CanvasRatioMenu({
  canvas,
  originalCanvas,
  onChange,
}: {
  canvas: ProjectCanvas;
  originalCanvas: ProjectCanvas | null;
  onChange: (canvas: ProjectCanvas) => void;
}) {
  const preset = findCanvasPreset(canvas);
  const isOriginal = isSameCanvas(originalCanvas, canvas);
  const currentLabel = isOriginal ? 'Gốc' : (preset?.id ?? `${canvas.width}×${canvas.height}`);
  // Khung chỉ lưu kích thước nên khi gốc trùng một tỉ lệ có sẵn thì cả hai cùng được đánh dấu.
  const check = (isSelected: boolean) =>
    isSelected ? <Check className="ratio-menu-check" size={16} /> : null;
  const presetItem = (item: CanvasPreset) => ({
    key: item.id,
    icon: <RatioShape canvas={item} />,
    label: <RatioLabel title={item.id} description={item.description} />,
    extra: check(preset?.id === item.id),
  });
  const items: MenuProps['items'] = [
    {
      key: originalKey,
      disabled: originalCanvas === null,
      icon: <RatioShape canvas={originalCanvas ?? { width: 1, height: 1 }} isOriginal />,
      label: (
        <RatioLabel
          title="Tỷ lệ khung hình gốc"
          description={
            originalCanvas
              ? `Theo clip đầu tiên (${originalCanvas.width}×${originalCanvas.height})`
              : 'Thêm clip vào track chính để dùng'
          }
        />
      ),
      extra: check(isOriginal),
    },
    { type: 'divider' },
    ...canvasPresets.filter((item) => item.orientation === 'landscape').map(presetItem),
    { type: 'divider' },
    ...canvasPresets.filter((item) => item.orientation === 'portrait').map(presetItem),
  ];

  return (
    <Dropdown
      trigger={['click']}
      placement="bottomLeft"
      rootClassName="canvas-ratio-dropdown"
      menu={{
        items,
        onClick: ({ key }) => {
          const next =
            key === originalKey ? originalCanvas : canvasPresets.find((item) => item.id === key);

          if (next) {
            onChange({ width: next.width, height: next.height });
          }
        },
      }}
    >
      <Button
        className="canvas-ratio-button"
        type="text"
        aria-label={`Tỉ lệ khung hình: ${currentLabel}`}
        title={`Tỉ lệ khung hình: ${currentLabel} (${canvas.width}×${canvas.height})`}
      >
        <RatioShape canvas={canvas} isOriginal={isOriginal} />
        <span className="canvas-ratio-button-label">Tỷ lệ khung hình</span>
      </Button>
    </Dropdown>
  );
}
