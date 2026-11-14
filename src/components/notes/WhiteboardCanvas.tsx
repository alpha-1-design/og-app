import { useMemo, useRef, useState } from 'react';
import { Check, ImageDown, Magnet, Trash2, Undo2 } from 'lucide-react';
import {
  bounds,
  snapStrokes,
  type Stroke,
  type StrokePoint,
} from '../../services/whiteboardGeometry';

const COLORS = ['#111827', '#dc2626', '#2563eb', '#16a34a'];

interface WhiteboardCanvasProps {
  strokes: Stroke[];
  onChange: (strokes: Stroke[]) => void;
  onDone: () => void;
}

export function WhiteboardCanvas({ strokes, onChange, onDone }: WhiteboardCanvasProps) {
  const [current, setCurrent] = useState<StrokePoint[]>([]);
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(3);
  const drawing = useRef(false);
  const surface = useRef<SVGSVGElement>(null);

  const allPoints = useMemo(
    () => [...strokes.flatMap((stroke) => stroke.points), ...current],
    [strokes, current],
  );

  const pointFrom = (event: React.PointerEvent): StrokePoint => {
    const rect = surface.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  const startStroke = (event: React.PointerEvent) => {
    event.preventDefault();
    surface.current?.setPointerCapture(event.pointerId);
    drawing.current = true;
    setCurrent([pointFrom(event)]);
  };

  const extendStroke = (event: React.PointerEvent) => {
    if (!drawing.current) return;
    const point = pointFrom(event);
    setCurrent((points) => {
      const last = points[points.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < 2) return points;
      return [...points, point];
    });
  };

  const finishStroke = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (current.length > 1) onChange([...strokes, { points: current, color, width }]);
    setCurrent([]);
  };

  const snap = () => {
    const { strokes: next, snapped } = snapStrokes(strokes);
    if (snapped > 0) onChange(next);
  };

  const undo = () => onChange(strokes.slice(0, -1));

  const exportPng = () => {
    if (allPoints.length === 0) return;
    const box = bounds(allPoints);
    const padding = 24;
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = (box.maxX - box.minX + padding * 2) * scale;
    canvas.height = (box.maxY - box.minY + padding * 2) * scale;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.scale(scale, scale);
    context.translate(-box.minX + padding, -box.minY + padding);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const stroke of [...strokes, ...(current.length > 1 ? [{ points: current, color, width }] : [])]) {
      context.strokeStyle = stroke.color;
      context.lineWidth = stroke.width;
      context.beginPath();
      stroke.points.forEach((point, index) => (index === 0 ? context.moveTo(point.x, point.y) : context.lineTo(point.x, point.y)));
      context.stroke();
    }
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = 'sketch.png';
    link.click();
  };

  const toPath = (points: StrokePoint[]) =>
    points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--bg)]">
      <header className="flex h-14 flex-none items-center gap-2 border-b border-[var(--border)] px-3">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">Sketch</h2>
        <button
          type="button"
          onClick={undo}
          disabled={strokes.length === 0}
          aria-label="Undo stroke"
          className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] disabled:opacity-40"
        >
          <Undo2 size={16} />
        </button>
        <button
          type="button"
          onClick={() => onChange([])}
          disabled={strokes.length === 0}
          aria-label="Clear board"
          className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] disabled:opacity-40"
        >
          <Trash2 size={16} />
        </button>
        <button
          type="button"
          onClick={snap}
          disabled={strokes.length === 0}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs hover:bg-[var(--hover)] disabled:opacity-40"
        >
          <Magnet size={14} /> Snap shapes
        </button>
        <button
          type="button"
          onClick={exportPng}
          disabled={allPoints.length === 0}
          aria-label="Export PNG"
          className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] disabled:opacity-40"
        >
          <ImageDown size={16} />
        </button>
        <button
          type="button"
          onClick={onDone}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs text-white"
        >
          <Check size={14} /> Done
        </button>
      </header>

      <div className="flex flex-none items-center gap-2 border-b border-[var(--border)] px-3 py-2">
        {COLORS.map((option) => (
          <button
            key={option}
            type="button"
            aria-label={`Color ${option}`}
            aria-pressed={color === option}
            onClick={() => setColor(option)}
            style={{ backgroundColor: option }}
            className={`size-6 rounded-full ${color === option ? 'ring-2 ring-[var(--accent)] ring-offset-2' : ''}`}
          />
        ))}
        {[2, 4, 8].map((option) => (
          <button
            key={option}
            type="button"
            aria-label={`Stroke width ${option}`}
            aria-pressed={width === option}
            onClick={() => setWidth(option)}
            className={`ml-1 flex h-8 w-8 items-center justify-center rounded-lg ${width === option ? 'bg-[var(--surface-3)]' : ''}`}
          >
            <span className="rounded-full bg-[var(--text)]" style={{ width: option + 2, height: option + 2 }} />
          </button>
        ))}
      </div>

      <svg
        ref={surface}
        onPointerDown={startStroke}
        onPointerMove={extendStroke}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        className="min-h-0 flex-1 touch-none select-none"
        role="img"
        aria-label="Whiteboard"
      >
        {strokes.map((stroke, index) => (
          <path
            key={index}
            d={toPath(stroke.points)}
            fill="none"
            stroke={stroke.color}
            strokeWidth={stroke.width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {current.length > 0 && (
          <path d={toPath(current)} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
    </div>
  );
}