import type { ProjectCanvas } from '@ag-go-video-editor/shared';
import { Button, Dropdown } from 'antd';
import { Ratio } from 'lucide-react';
import { canvasPresets, findCanvasPreset } from '../lib/canvas';

export function CanvasRatioMenu({
  canvas,
  onChange,
}: {
  canvas: ProjectCanvas;
  onChange: (canvas: ProjectCanvas) => void;
}) {
  const preset = findCanvasPreset(canvas);

  return (
    <Dropdown
      trigger={['click']}
      menu={{
        selectable: true,
        selectedKeys: preset ? [preset.id] : [],
        items: canvasPresets.map((item) => ({
          key: item.id,
          label: `${item.label} (${item.width}×${item.height})`,
        })),
        onClick: ({ key }) => {
          const next = canvasPresets.find((item) => item.id === key);

          if (next) {
            onChange({ width: next.width, height: next.height });
          }
        },
      }}
    >
      <Button
        className="canvas-ratio-button"
        icon={<Ratio size={16} />}
        aria-label="Tỉ lệ khung hình"
        title="Tỉ lệ khung hình"
      >
        {preset?.id ?? `${canvas.width}×${canvas.height}`}
      </Button>
    </Dropdown>
  );
}
