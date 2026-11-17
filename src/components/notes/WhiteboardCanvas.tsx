import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBackClose } from '../../services/backNavigation';
import {
  Check,
  Eraser,
  ImageDown,
  PenLine,
  Redo2,
  Sparkles,
  Trash2,
  Undo2,
  Waves,
  X,
} from 'lucide-react';
import {
  bounds,
  cleanStrokes,
  distanceToStroke,
  type InkCleanMode,
  type Stroke,
  type StrokePoint,
} from '../../services/whiteboardGeometry';

const COLORS = ['#1c2620', '#c2452d', '#2f5fa8', '#2f7d4f', '#7a4a9c'];
const WIDTHS = [2, 4, 8];
const TAP_SLOP = 8;
const SELECT_RADIUS = 20;
const ERASE_RADIUS = 18;

type Tool = 'pen' | 'eraser';

interface WhiteboardCanvasProps {
  strokes: Stroke[];
  onChange: (strokes: Stroke[]) => void;
  onDone: () => void;
}

function toPath(points: StrokePoint[]): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(' ');
}

export function WhiteboardCanvas({ strokes, onChange, onDone }: WhiteboardCanvasProps) {
  useBackClose(onDone);
  const [current, setCurrent] = useState<StrokePoint[]>([]);
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(4);
  const [tool, setTool] = useState<Tool>('pen');
  const [selected, setSelected] = useState<number | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [, forceHistory] = useState(0);

  const surface = useRef<SVGSVGElement>(null);
  const drawing = useRef(false);
  const erasing = useRef(false);
  const gesture = useRef({ startX: 0, startY: 0, moved: 0, startedAt: 0 });
  const past = useRef<Stroke[][]>([]);
  const future = useRef<Stroke[][]>([]);
  const eraserSnapshot = useRef<Stroke[] | null>(null);

  const allPoints = useMemo(
    () => [...strokes.flatMap((stroke) => stroke.points), ...current],
    [strokes, current],
  );

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), 2400);
    return () => window.clearTimeout(timer);
  }, [status]);

  const commit = useCallback(
    (next: Stroke[], { history = true }: { history?: boolean } = {}) => {
      if (history) {
        past.current = [...past.current.slice(-49), strokes];
        future.current = [];
      }
      onChange(next);
      forceHistory((value) => value + 1);
    },
    [onChange, strokes],
  );

  const pointFrom = (event: React.PointerEvent): StrokePoint => {
    const rect = surface.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  const nearestStroke = (point: StrokePoint, limit: number): number | null => {
    let best: number | null = null;
    let bestDistance = limit;
    strokes.forEach((stroke, index) => {
      const distance = distanceToStroke(point, stroke);
      if (distance <= bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });
    return best;
  };

  const startStroke = (event: React.PointerEvent) => {
    event.preventDefault();
    surface.current?.setPointerCapture(event.pointerId);
    const point = pointFrom(event);
    gesture.current = { startX: point.x, startY: point.y, moved: 0, startedAt: Date.now() };

    if (tool === 'eraser') {
      erasing.current = true;
      eraserSnapshot.current = strokes;
      const index = nearestStroke(point, ERASE_RADIUS);
      if (index !== null) commit(strokes.filter((_, strokeIndex) => strokeIndex !== index), { history: false });
      return;
    }

    drawing.current = true;
    setCurrent([point]);
  };

  const extendStroke = (event: React.PointerEvent) => {
    const point = pointFrom(event);
    gesture.current.moved = Math.max(
      gesture.current.moved,
      Math.hypot(point.x - gesture.current.startX, point.y - gesture.current.startY),
    );

    if (erasing.current) {
      const index = nearestStroke(point, ERASE_RADIUS);
      if (index !== null) commit(strokes.filter((_, strokeIndex) => strokeIndex !== index), { history: false });
      return;
    }

    if (!drawing.current) return;
    setCurrent((points) => {
      const last = points[points.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < 1.6) return points;
      return [...points, point];
    });
  };

  const finishStroke = () => {
    if (erasing.current) {
      erasing.current = false;
      const snapshot = eraserSnapshot.current;
      eraserSnapshot.current = null;
      if (snapshot && snapshot.length !== strokes.length) {
        past.current = [...past.current.slice(-49), snapshot];
        future.current = [];
        forceHistory((value) => value + 1);
      }
      return;
    }

    if (!drawing.current) return;
    drawing.current = false;

    const tapped = gesture.current.moved < TAP_SLOP && Date.now() - gesture.current.startedAt < 400;
    if (tapped && current.length < 3) {
      setCurrent([]);
      const point = { x: gesture.current.startX, y: gesture.current.startY };
      const index = nearestStroke(point, SELECT_RADIUS);
      setSelected(index);
      if (index !== null) setStatus('Stroke selected — clean up or smooth just that line');
      return;
    }

    if (current.length > 1) {
      commit([...strokes, { points: current, color, width }]);
      setSelected(strokes.length);
    }
    setCurrent([]);
  };

  const undo = () => {
    const previous = past.current.at(-1);
    if (!previous) return;
    past.current = past.current.slice(0, -1);
    future.current = [strokes, ...future.current].slice(0, 50);
    onChange(previous);
    setSelected(null);
    forceHistory((value) => value + 1);
  };

  const redo = () => {
    const [next, ...rest] = future.current;
    if (!next) return;
    future.current = rest;
    past.current = [...past.current, strokes];
    onChange(next);
    setSelected(null);
    forceHistory((value) => value + 1);
  };

  const transform = (mode: InkCleanMode) => {
    if (strokes.length === 0) return;
    const target = selected;
    const { strokes: next, changed } = cleanStrokes(strokes, mode, target);
    if (changed === 0) {
      setStatus('Nothing to clean up in that stroke');
      return;
    }
    past.current = [...past.current.slice(-49), strokes];
    future.current = [];
    onChange(next);
    setSelected(null);
    setStatus(
      target == null
        ? `${mode === 'shape' ? 'Snapped' : 'Smoothed'} ${changed} ${changed === 1 ? 'stroke' : 'strokes'}`
        : mode === 'shape'
          ? 'Shape cleaned'
          : 'Stroke smoothed',
    );
    forceHistory((value) => value + 1);
  };

  const exportPng = () => {
    if (allPoints.length === 0) return;
    const box = bounds(allPoints);
    const padding = 28;
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = (box.maxX - box.minX + padding * 2) * scale;
    canvas.height = (box.maxY - box.minY + padding * 2) * scale;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.scale(scale, scale);
    context.translate(-box.minX + padding, -box.minY + padding);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const stroke of strokes) {
      context.strokeStyle = stroke.color;
      context.lineWidth = stroke.width;
      context.beginPath();
      stroke.points.forEach((point, index) =>
        index === 0 ? context.moveTo(point.x, point.y) : context.lineTo(point.x, point.y),
      );
      context.stroke();
    }
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = 'og-sketch.png';
    link.click();
  };

  const canUndo = past.current.length > 0;
  const canRedo = future.current.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex flex-col pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] bg-[var(--bg)] text-[var(--text)]">
      <header
        className="flex flex-none items-center gap-1.5 border-b border-[var(--border)] px-3 pb-2"
        style={{ paddingTop: 'calc(var(--safe-area-top) + 8px)' }}
      >
        <button
          type="button"
          onClick={onDone}
          aria-label="Close sketch"
          className="flex size-11 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--hover)]"
        >
          <X size={18} />
        </button>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">Sketch</h2>
        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          aria-label="Undo"
          className="flex size-11 items-center justify-center rounded-xl hover:bg-[var(--hover)] disabled:opacity-35"
        >
          <Undo2 size={17} />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          aria-label="Redo"
          className="flex size-11 items-center justify-center rounded-xl hover:bg-[var(--hover)] disabled:opacity-35"
        >
          <Redo2 size={17} />
        </button>
        <button
          type="button"
          onClick={exportPng}
          disabled={allPoints.length === 0}
          aria-label="Export PNG"
          className="flex size-11 items-center justify-center rounded-xl hover:bg-[var(--hover)] disabled:opacity-35"
        >
          <ImageDown size={17} />
        </button>
        <button
          type="button"
          onClick={onDone}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent-ink)] px-3.5 text-xs font-semibold text-[var(--bg)]"
        >
          <Check size={14} /> Save sketch
        </button>
      </header>

      <div className="flex flex-none items-center gap-1.5 overflow-x-auto border-b border-[var(--border)] px-2.5 py-2 no-scrollbar">
        <div className="flex items-center gap-0.5 rounded-xl bg-[var(--surface-2)] p-0.5" role="group" aria-label="Drawing tool">
          <button
            type="button"
            onClick={() => setTool('pen')}
            aria-pressed={tool === 'pen'}
            aria-label="Draw with pen"
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              tool === 'pen' ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] shadow-sm' : 'text-[var(--muted)] hover:bg-[var(--hover)]'
            }`}
          >
            <PenLine size={16} aria-hidden="true" /> Draw
          </button>
          <button
            type="button"
            onClick={() => {
              setTool('eraser');
              setSelected(null);
            }}
            aria-pressed={tool === 'eraser'}
            aria-label="Erase strokes"
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              tool === 'eraser' ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] shadow-sm' : 'text-[var(--muted)] hover:bg-[var(--hover)]'
            }`}
          >
            <Eraser size={16} aria-hidden="true" /> Erase
          </button>
        </div>

        <div className="mx-0.5 h-6 w-px bg-[var(--border)]" aria-hidden="true" />

        {COLORS.map((option) => (
          <button
            key={option}
            type="button"
            aria-label={`Colour ${option}`}
            aria-pressed={color === option}
            onClick={() => {
              setColor(option);
              setTool('pen');
            }}
            style={{ backgroundColor: option }}
            className={`size-6 shrink-0 rounded-full transition-transform ${
              color === option ? 'scale-110 ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg)]' : ''
            }`}
          />
        ))}

        <div className="mx-0.5 h-6 w-px bg-[var(--border)]" aria-hidden="true" />

        {WIDTHS.map((option) => (
          <button
            key={option}
            type="button"
            aria-label={`Stroke width ${option}`}
            aria-pressed={width === option}
            onClick={() => setWidth(option)}
            className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${
              width === option ? 'bg-[var(--surface-3)]' : 'hover:bg-[var(--hover)]'
            }`}
          >
            <span className="rounded-full bg-[var(--text)]" style={{ width: option + 2, height: option + 2 }} />
          </button>
        ))}
      </div>

      <div className="relative min-h-0 flex-1">
        <svg
          ref={surface}
          onPointerDown={startStroke}
          onPointerMove={extendStroke}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          onPointerLeave={finishStroke}
          className="h-full w-full touch-none select-none"
          style={{ touchAction: 'none' }}
          role="application"
          aria-label="Sketch board. Draw with one finger. Tap a line to edit only that line."
        >
          <defs>
            <pattern id="og-dots" width="22" height="22" patternUnits="userSpaceOnUse">
              <circle cx="1.4" cy="1.4" r="1.1" fill="var(--border-2)" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#og-dots)" pointerEvents="none" />

          {selected != null && strokes[selected] && (
            <path
              d={toPath(strokes[selected].points)}
              fill="none"
              stroke="var(--accent)"
              strokeOpacity="0.35"
              strokeWidth={strokes[selected].width + 12}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}

          {strokes.map((stroke, index) => (
            <path
              key={index}
              d={toPath(stroke.points)}
              fill="none"
              stroke={stroke.color}
              strokeWidth={stroke.width}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          ))}
          {current.length > 1 && (
            <path
              d={toPath(current)}
              fill="none"
              stroke={color}
              strokeWidth={width}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}
        </svg>

        {strokes.length === 0 && current.length === 0 && (
          <div className="pointer-events-none absolute inset-x-0 top-10 mx-auto max-w-[16rem] text-center">
            <p className="text-sm font-medium text-[var(--muted)]">Draw anything</p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--muted-2)]">
              Draw rough lines, then tap a line and use Clean up or Smooth. Tap Save sketch when you’re happy.
            </p>
          </div>
        )}

        {status && (
          <div
            role="status"
            className="pointer-events-none absolute inset-x-4 bottom-4 mx-auto w-fit rounded-full bg-[var(--text)] px-3.5 py-2 text-xs font-medium text-[var(--bg)] shadow-lg motion-safe:animate-[og-rise-in_200ms_ease-out]"
          >
            {status}
          </div>
        )}
      </div>

      <div
        className="flex flex-none items-center gap-2 border-t border-[var(--border)] bg-[var(--surface)] px-3 pt-2"
        style={{ paddingBottom: 'calc(var(--safe-area-bottom) + 8px)' }}
      >
        <button
          type="button"
          onClick={() => transform('shape')}
          disabled={strokes.length === 0}
          aria-label={selected == null ? 'Clean up all lines' : 'Clean up selected line'}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent-ink)] disabled:opacity-40"
        >
          <Sparkles size={15} /> {selected == null ? 'Clean up' : 'Clean this line'}
        </button>
        <button
          type="button"
          onClick={() => transform('smooth')}
          disabled={strokes.length === 0}
          aria-label={selected == null ? 'Smooth all lines' : 'Smooth selected line'}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] text-xs font-medium text-[var(--text-2)] disabled:opacity-40"
        >
          <Waves size={15} /> {selected == null ? 'Smooth lines' : 'Smooth this line'}
        </button>
        <button
          type="button"
          onClick={() => {
            if (strokes.length === 0) return;
            commit([]);
            setSelected(null);
            setStatus('Board cleared — undo to bring it back');
          }}
          disabled={strokes.length === 0}
          className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--muted)] disabled:opacity-40"
          aria-label="Clear board"
        >
          <Trash2 size={16} />
        </button>
        <p className="sr-only sm:not-sr-only sm:px-1 sm:text-[10px] sm:text-[var(--muted)]">
          Tap a line first to affect only that line.
        </p>
      </div>
    </div>
  );
}
