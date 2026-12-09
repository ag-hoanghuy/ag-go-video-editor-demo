import type { ProjectCanvas } from '@ag-go-video-editor/shared';
import { useRef } from 'react';
import { canvasPresets, findCanvasPreset } from '../lib/canvas';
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
  clip: TimelineClip | null;
  media: LocalMediaItem | null;
  onCanvasChange: (canvas: ProjectCanvas) => void;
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

function readNumber(value: string, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function PropertiesPanel({
  canvas,
  clip,
  media,
  onCanvasChange,
  onClipChange,
  onClipEditStart,
  onClipEditEnd,
}: PropertiesPanelProps) {
  const isDraggingSliderRef = useRef(false);

  if (!clip) {
    const preset = findCanvasPreset(canvas);

    return (
      <aside className="properties-panel" aria-label="Thuộc tính">
        <span className="panel-kicker">Dự án</span>
        <label className="properties-field">
          <span>Tỉ lệ khung hình</span>
          <select
            value={preset?.id ?? ''}
            onChange={(event) => {
              const next = canvasPresets.find((item) => item.id === event.currentTarget.value);

              if (next) {
                onCanvasChange({ width: next.width, height: next.height });
              }
            }}
          >
            {preset ? null : <option value="">{`${canvas.width}×${canvas.height}`}</option>}
            {canvasPresets.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label} ({item.width}×{item.height})
              </option>
            ))}
          </select>
        </label>
        <p className="properties-hint">
          Chọn một clip trên dòng thời gian để chỉnh vị trí và kích thước.
        </p>
      </aside>
    );
  }

  const transform = getClipTransform(clip);
  const pixels = toCanvasPixels(transform, canvas);
  const setPosition = (axis: 'x' | 'y', value: string) => {
    const next = fromCanvasPixels({ ...pixels, [axis]: readNumber(value, pixels[axis]) }, canvas);
    onClipChange({ transform: { ...transform, ...next } }, false);
  };
  const setText = (changes: Partial<TimelineTextStyle>) => {
    if (clip.text) {
      onClipChange({ text: { ...clip.text, ...changes } }, false);
    }
  };

  return (
    <aside className="properties-panel" aria-label="Thuộc tính">
      <span className="panel-kicker">{clipKindLabels[clip.kind]}</span>
      <strong className="properties-title">
        {clip.kind === 'text' ? clip.text?.content : media?.name}
      </strong>

      {clip.kind === 'text' && clip.text ? (
        <>
          <label className="properties-field">
            <span>Nội dung</span>
            <textarea
              rows={3}
              maxLength={500}
              value={clip.text.content}
              onChange={(event) => setText({ content: event.currentTarget.value })}
            />
          </label>
          <div className="properties-row">
            <label className="properties-field">
              <span>Cỡ chữ</span>
              <input
                type="number"
                min={1}
                max={200}
                value={clip.text.size}
                onChange={(event) =>
                  setText({
                    size: Math.min(200, Math.max(1, readNumber(event.currentTarget.value, 10))),
                  })
                }
              />
            </label>
            <label className="properties-field">
              <span>Màu</span>
              <input
                type="color"
                value={clip.text.color}
                onChange={(event) => setText({ color: event.currentTarget.value.toUpperCase() })}
              />
            </label>
          </div>
          <label className="properties-check">
            <input
              type="checkbox"
              checked={clip.text.bold}
              onChange={(event) => setText({ bold: event.currentTarget.checked })}
            />
            Chữ đậm
          </label>
        </>
      ) : (
        <label className="properties-field">
          <span>Thu phóng ({Math.round(transform.scale * 100)}%)</span>
          <input
            type="range"
            min={5}
            max={400}
            step={1}
            value={Math.round(transform.scale * 100)}
            onPointerDown={() => {
              isDraggingSliderRef.current = true;
              onClipEditStart();
            }}
            onPointerUp={() => {
              isDraggingSliderRef.current = false;
              onClipEditEnd();
            }}
            onChange={(event) =>
              onClipChange(
                {
                  transform: {
                    ...transform,
                    scale: readNumber(event.currentTarget.value, 100) / 100,
                  },
                },
                isDraggingSliderRef.current,
              )
            }
          />
        </label>
      )}

      <div className="properties-row">
        <label className="properties-field">
          <span>Vị trí X</span>
          <input
            type="number"
            value={pixels.x}
            onChange={(event) => setPosition('x', event.currentTarget.value)}
          />
        </label>
        <label className="properties-field">
          <span>Vị trí Y</span>
          <input
            type="number"
            value={pixels.y}
            onChange={(event) => setPosition('y', event.currentTarget.value)}
          />
        </label>
      </div>

      <button
        className="properties-reset"
        type="button"
        disabled={transform.scale === 1 && transform.x === 0 && transform.y === 0}
        onClick={() => onClipChange({ transform: identityClipTransform }, false)}
      >
        Đặt lại vị trí và kích thước
      </button>
    </aside>
  );
}

export function TextPanel({ onAddText }: { onAddText: () => void }) {
  return (
    <section className="media-library text-panel" aria-label="Văn bản">
      <div className="panel-heading">
        <div>
          <span className="panel-kicker">Văn bản</span>
          <h1>Chữ trên video</h1>
        </div>
      </div>
      <button className="import-media-button" type="button" onClick={onAddText}>
        <span aria-hidden="true">＋</span>
        Thêm chữ
      </button>
      <p className="media-library-hint">
        Chữ được thêm tại vị trí playhead trên một track mới, dài 5 giây. Chọn chữ để sửa nội dung,
        cỡ chữ, màu và kéo vị trí trên khung xem trước.
      </p>
    </section>
  );
}
