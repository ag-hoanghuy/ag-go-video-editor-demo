import { Button, Checkbox, ColorPicker, Input, InputNumber, Slider } from 'antd';
import { Plus, RotateCcw } from 'lucide-react';
import type { ProjectCanvas } from '@ag-go-video-editor/shared';
import { useRef } from 'react';
import type { LocalMediaItem } from '../lib/local-media';
import {
  identityClipTransform,
  type TimelineClip,
  type TimelineClipTransform,
  type TimelineTextStyle,
} from '../lib/timeline';
import { fromCanvasPixels, getClipTransform, toCanvasPixels } from '../lib/timeline-layers';

export interface ClipChanges {
  transform?: TimelineClipTransform;
  text?: TimelineTextStyle;
}

interface PropertiesPanelProps {
  canvas: ProjectCanvas;
  clip: TimelineClip;
  media: LocalMediaItem | null;
  // transient: đang kéo thanh trượt, gom cả lần kéo thành một bước hoàn tác.
  onClipChange: (changes: ClipChanges, transient: boolean) => void;
  onClipEditStart: () => void;
  onClipEditEnd: () => void;
}

const clipKindLabels: Record<TimelineClip['kind'], string> = {
  video: 'Video',
  image: 'Ảnh',
  text: 'Chữ',
};

export function PropertiesPanel({
  canvas,
  clip,
  media,
  onClipChange,
  onClipEditStart,
  onClipEditEnd,
}: PropertiesPanelProps) {
  const isDraggingSliderRef = useRef(false);
  const transform = getClipTransform(clip);
  const pixels = toCanvasPixels(transform, canvas);
  const setPosition = (axis: 'x' | 'y', value: number | null) => {
    if (value === null) {
      return;
    }

    const next = fromCanvasPixels({ ...pixels, [axis]: value }, canvas);
    onClipChange({ transform: { ...transform, ...next } }, false);
  };
  const setText = (changes: Partial<TimelineTextStyle>) => {
    if (clip.text) {
      onClipChange({ text: { ...clip.text, ...changes } }, false);
    }
  };
  // Thanh trượt antd không báo lúc nhả chuột ngoài thanh, nên nghe pointerup trên cả cửa sổ.
  const startScaleDrag = () => {
    isDraggingSliderRef.current = true;
    onClipEditStart();
    window.addEventListener(
      'pointerup',
      () => {
        isDraggingSliderRef.current = false;
        onClipEditEnd();
      },
      { once: true },
    );
  };

  return (
    <aside className="properties-panel" aria-label="Thuộc tính">
      <div className="properties-heading">
        <span className="panel-kicker">{clipKindLabels[clip.kind]}</span>
        <strong className="properties-title">
          {clip.kind === 'text' ? clip.text?.content : media?.name}
        </strong>
      </div>

      {clip.kind === 'text' && clip.text ? (
        <>
          <label className="properties-field">
            <span>Nội dung</span>
            <Input.TextArea
              autoSize={{ minRows: 3, maxRows: 8 }}
              maxLength={500}
              value={clip.text.content}
              onChange={(event) => setText({ content: event.currentTarget.value })}
            />
          </label>
          <div className="properties-row">
            <label className="properties-field">
              <span>Cỡ chữ</span>
              <InputNumber
                className="properties-number"
                min={1}
                max={200}
                value={clip.text.size}
                onChange={(value) => {
                  if (value !== null) {
                    setText({ size: Math.min(200, Math.max(1, value)) });
                  }
                }}
              />
            </label>
            <div className="properties-field">
              <span>Màu</span>
              <ColorPicker
                className="properties-color"
                disabledAlpha
                showText
                value={clip.text.color}
                onChangeComplete={(color) => setText({ color: color.toHexString().toUpperCase() })}
              />
            </div>
          </div>
          <Checkbox
            checked={clip.text.bold}
            onChange={(event) => setText({ bold: event.target.checked })}
          >
            Chữ đậm
          </Checkbox>
        </>
      ) : (
        <div className="properties-field">
          <span>Thu phóng ({Math.round(transform.scale * 100)}%)</span>
          <div onPointerDown={startScaleDrag}>
            <Slider
              min={5}
              max={400}
              step={1}
              value={Math.round(transform.scale * 100)}
              tooltip={{ formatter: (value) => `${value}%` }}
              onChange={(value) =>
                onClipChange(
                  { transform: { ...transform, scale: value / 100 } },
                  isDraggingSliderRef.current,
                )
              }
            />
          </div>
        </div>
      )}

      <div className="properties-row">
        <label className="properties-field">
          <span>Vị trí X</span>
          <InputNumber
            className="properties-number"
            value={pixels.x}
            onChange={(value) => setPosition('x', value)}
          />
        </label>
        <label className="properties-field">
          <span>Vị trí Y</span>
          <InputNumber
            className="properties-number"
            value={pixels.y}
            onChange={(value) => setPosition('y', value)}
          />
        </label>
      </div>

      <Button
        className="properties-reset"
        block
        icon={<RotateCcw size={14} />}
        disabled={transform.scale === 1 && transform.x === 0 && transform.y === 0}
        onClick={() => onClipChange({ transform: identityClipTransform }, false)}
      >
        Đặt lại vị trí và kích thước
      </Button>
    </aside>
  );
}

export function TextPanel({ onAddText }: { onAddText: () => void }) {
  return (
    <section className="media-library text-panel" aria-label="Văn bản">
      <div className="panel-heading">
        <h1>Văn bản</h1>
      </div>
      <ul className="media-list">
        <li>
          <button className="text-preset-card" type="button" onClick={onAddText}>
            <span className="text-preset-sample">Nhập chữ</span>
            <span className="text-preset-label">
              <Plus size={14} aria-hidden="true" />
              Thêm chữ
            </span>
          </button>
        </li>
      </ul>
      <p className="media-library-hint">
        Chữ được thêm tại vị trí playhead trên một track mới, dài 5 giây. Chọn chữ để sửa nội dung,
        cỡ chữ, màu và kéo vị trí trên khung xem trước.
      </p>
    </section>
  );
}
