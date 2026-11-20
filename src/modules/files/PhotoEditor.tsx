import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Crop as CropIcon, Eraser, Pencil, RotateCw, SlidersHorizontal, Undo2, X } from 'lucide-react';

export type PhotoEditMode = 'draw' | 'crop' | 'edit';

interface Stroke {
  color: string;
  /** Line width as a fraction of the image width, so it exports at full resolution. */
  width: number;
  points: Array<[number, number]>;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PhotoEditorProps {
  src: string;
  mode: PhotoEditMode;
  onCancel: () => void;
  onSave: (dataUrl: string) => Promise<void> | void;
}

const MAX_EXPORT_PX = 2400;
const COLORS = ['#ffffff', '#171614', '#e2564a', '#e0a528', '#3f9d5a', '#3b7ff6', '#a855f7'];
const MODE_TITLE: Record<PhotoEditMode, string> = {
  draw: 'Draw on photo',
  crop: 'Crop photo',
  edit: 'Adjust photo',
};

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Canvas editor for a photo: freehand drawing, crop rectangle and tone
 * adjustments. Everything is composed once, on save, at the photo's own
 * resolution (capped) so the exported copy is not a screen-resolution screenshot.
 */
export function PhotoEditor({ src, mode, onCancel, onSave }: PhotoEditorProps) {
  const [working, setWorking] = useState(src);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState(COLORS[2]);
  const [brush, setBrush] = useState(0.014);
  const [crop, setCrop] = useState<Rect>({ x: 0.06, y: 0.06, w: 0.88, h: 0.88 });
  const [ratio, setRatio] = useState<'free' | '1:1' | '4:3' | '16:9'>('free');
  const [rotation, setRotation] = useState(0);
  const [flipX, setFlipX] = useState(false);
  const [brightness, setBrightness] = useState(1);
  const [contrast, setContrast] = useState(1);
  const [saturate, setSaturate] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** False while a fresh image is loading, so the photo can bootstrap invisibly. */
  const [imageReady, setImageReady] = useState(false);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draft = useRef<Stroke | null>(null);
  const drag = useRef<{ kind: 'move' | 'nw' | 'ne' | 'sw' | 'se'; startX: number; startY: number; rect: Rect } | null>(null);

  // Fit the photo inside the available area; overlays use the same rectangle so
  // normalised coordinates always line up with what the user sees.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const measure = () => setBox({ w: host.clientWidth, h: host.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  const rotated = rotation % 180 !== 0;
  const shownW = rotated ? natural.h : natural.w;
  const shownH = rotated ? natural.w : natural.h;
  const fitted = (() => {
    if (!shownW || !shownH || !box.w || !box.h) return { w: 0, h: 0, left: 0, top: 0 };
    const scale = Math.min(box.w / shownW, box.h / shownH);
    const w = shownW * scale;
    const h = shownH * scale;
    return { w, h, left: (box.w - w) / 2, top: (box.h - h) / 2 };
  })();

  const paint = (context: CanvasRenderingContext2D, width: number, height: number, list: Stroke[]) => {
    context.clearRect(0, 0, width, height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const stroke of list) {
      context.strokeStyle = stroke.color;
      context.lineWidth = Math.max(1, stroke.width * width);
      context.beginPath();
      stroke.points.forEach(([x, y], index) => {
        if (index === 0) context.moveTo(x * width, y * height);
        else context.lineTo(x * width, y * height);
      });
      context.stroke();
    }
  };

  // Redraw the stroke layer whenever the photo, its size or the strokes change.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !fitted.w || !fitted.h) return;
    const ratioPx = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(fitted.w * ratioPx);
    canvas.height = Math.round(fitted.h * ratioPx);
    const context = canvas.getContext('2d');
    if (!context) return;
    paint(context, canvas.width, canvas.height, strokes);
  }, [strokes, fitted.w, fitted.h]);

  const compose = async (): Promise<string | null> => {
    const image = imageRef.current;
    if (!image) return null;
    const scale = Math.min(1, MAX_EXPORT_PX / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    // Flatten the photo, its tone adjustments, the flip and the strokes first,
    // then turn the finished layer so drawing and cropping never have to deal
    // with a rotated coordinate system.
    const layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
    const context = layer.getContext('2d');
    if (!context) return null;
    context.save();
    context.filter = `brightness(${brightness}) contrast(${contrast}) saturate(${saturate})`;
    context.translate(width / 2, height / 2);
    context.scale(flipX ? -1 : 1, 1);
    context.drawImage(image, -width / 2, -height / 2, width, height);
    context.restore();
    paint(context, width, height, strokes);

    let source = layer;
    if (rotation % 360 !== 0) {
      const turned = document.createElement('canvas');
      turned.width = rotation % 180 === 0 ? width : height;
      turned.height = rotation % 180 === 0 ? height : width;
      const turnedContext = turned.getContext('2d');
      if (!turnedContext) return null;
      turnedContext.translate(turned.width / 2, turned.height / 2);
      turnedContext.rotate((rotation * Math.PI) / 180);
      turnedContext.drawImage(layer, -width / 2, -height / 2);
      source = turned;
    }

    if (mode !== 'crop') return source.toDataURL('image/jpeg', 0.9);

    const cut = document.createElement('canvas');
    cut.width = Math.max(1, Math.round(source.width * crop.w));
    cut.height = Math.max(1, Math.round(source.height * crop.h));
    const cutContext = cut.getContext('2d');
    if (!cutContext) return null;
    cutContext.drawImage(
      source,
      Math.round(source.width * crop.x),
      Math.round(source.height * crop.y),
      cut.width,
      cut.height,
      0,
      0,
      cut.width,
      cut.height,
    );
    return cut.toDataURL('image/jpeg', 0.9);
  };

  /** Flattens adjustments and strokes into a new working image. */
  const applyAdjustments = async () => {
    setBusy(true);
    setError(null);
    try {
      const made = await compose();
      if (!made) {
        setError('This photo could not be processed.');
        return;
      }
      setWorking(made);
      setStrokes([]);
      setRotation(0);
      setFlipX(false);
      setBrightness(1);
      setContrast(1);
      setSaturate(1);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const made = await compose();
      if (!made) {
        setError('This photo could not be processed.');
        return;
      }
      await onSave(made);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The edited photo could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = event.currentTarget.getBoundingClientRect();
    return [clamp01((event.clientX - rect.left) / rect.width), clamp01((event.clientY - rect.top) / rect.height)];
  };

  const startMove = (kind: 'move' | 'nw' | 'ne' | 'sw' | 'se', event: ReactPointerEvent<HTMLElement>) => {
    if (mode !== 'crop') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { kind, startX: event.clientX, startY: event.clientY, rect: crop };
  };

  const moveCrop = (event: ReactPointerEvent<HTMLElement>) => {
    const active = drag.current;
    if (!active || !fitted.w || !fitted.h) return;
    const dx = (event.clientX - active.startX) / fitted.w;
    const dy = (event.clientY - active.startY) / fitted.h;
    const start = active.rect;
    let next: Rect = { ...start };
    if (active.kind === 'move') {
      next.x = clamp01(Math.min(start.x + dx, 1 - start.w));
      next.y = clamp01(Math.min(start.y + dy, 1 - start.h));
    } else {
      const left = active.kind === 'nw' || active.kind === 'sw';
      const top = active.kind === 'nw' || active.kind === 'ne';
      let x = start.x;
      let y = start.y;
      let w = start.w;
      let h = start.h;
      if (left) {
        const nx = Math.min(start.x + dx, start.x + start.w - 0.1);
        w = start.w + (start.x - nx);
        x = nx;
      } else {
        w = Math.max(0.1, Math.min(start.w + dx, 1 - start.x));
      }
      if (top) {
        const ny = Math.min(start.y + dy, start.y + start.h - 0.1);
        h = start.h + (start.y - ny);
        y = ny;
      } else {
        h = Math.max(0.1, Math.min(start.h + dy, 1 - start.y));
      }
      if (ratio !== 'free') {
        const target = ratio === '1:1' ? 1 : ratio === '4:3' ? 4 / 3 : 16 / 9;
        const photoRatio = (natural.w || 1) / (natural.h || 1);
        // Keep the selection looking like the chosen shape on screen.
        h = Math.min(1 - y, (w * photoRatio) / target);
        if (left) x = Math.min(x, start.x + start.w - w);
      }
      next = { x: clamp01(x), y: clamp01(y), w: clamp01(w), h: clamp01(h) };
    }
    setCrop(next);
  };

  const previewFilter = mode === 'edit'
    ? `brightness(${brightness}) contrast(${contrast}) saturate(${saturate})`
    : undefined;

  // A new working image has to load before it can be measured again.
  useEffect(() => {
    setImageReady(false);
  }, [working]);

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black text-white">
      <header className="flex flex-none items-center gap-2 px-3 pb-2 pt-[calc(var(--safe-area-top)+8px)]">
        <button type="button" onClick={onCancel} aria-label="Close editor" className="grid size-11 place-items-center rounded-full bg-white/10 active:bg-white/20">
          <X size={20} aria-hidden="true" />
        </button>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{MODE_TITLE[mode]}</span>
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy}
          className="min-h-11 rounded-full bg-white px-4 text-sm font-semibold text-black disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Save copy'}
        </button>
      </header>

      <div ref={hostRef} className="relative min-h-0 flex-1 touch-none select-none overflow-hidden">
        {/* The photo mounts even before the host is measured — a 1×1 invisible
            bootstrap. Gating the element behind the measured rectangle would
            deadlock: fitted needs natural, natural needs onLoad, onLoad needs
            the element. */}
        {(!imageReady || fitted.w > 0) && (
          <div
            style={
              fitted.w > 0
                ? { left: fitted.left, top: fitted.top, width: fitted.w, height: fitted.h }
                : { left: 0, top: 0, width: 1, height: 1 }
            }
            className={fitted.w > 0 ? 'absolute' : 'pointer-events-none absolute opacity-0'}
          >
            <img
              ref={imageRef}
              src={working}
              alt=""
              draggable={false}
              onLoad={(event) => {
                const image = event.currentTarget;
                setNatural({ w: image.naturalWidth, h: image.naturalHeight });
                setImageReady(true);
              }}
              className="h-full w-full object-fill"
              style={{
                transform: `${flipX && mode === 'edit' ? 'scaleX(-1) ' : ''}rotate(${mode === 'edit' ? rotation : 0}deg)`,
                filter: previewFilter,
              }}
            />
            {fitted.w > 0 && mode !== 'edit' && (
              <canvas
                ref={canvasRef}
                className="absolute inset-0 h-full w-full touch-none"
                style={{ cursor: mode === 'draw' ? 'crosshair' : 'default' }}
                onPointerDown={(event) => {
                  if (mode !== 'draw') return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  const point = pointFromEvent(event);
                  draft.current = { color, width: brush, points: [point] };
                  setStrokes((current) => [...current, draft.current!]);
                }}
                onPointerMove={(event) => {
                  if (!draft.current) return;
                  const point = pointFromEvent(event);
                  draft.current.points.push(point);
                  setStrokes((current) => [...current.slice(0, -1), { ...draft.current! }]);
                }}
                onPointerUp={() => {
                  draft.current = null;
                }}
                onPointerCancel={() => {
                  draft.current = null;
                }}
              />
            )}
            {fitted.w > 0 && mode === 'crop' && (
              <>
                <div
                  className="absolute inset-0 bg-black/50"
                  style={{
                    clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 ${crop.y * 100}%, ${crop.x * 100}% ${crop.y * 100}%, ${crop.x * 100}% ${(crop.y + crop.h) * 100}%, ${(crop.x + crop.w) * 100}% ${(crop.y + crop.h) * 100}%, ${(crop.x + crop.w) * 100}% ${crop.y * 100}%, 0 ${crop.y * 100}%)`,
                  }}
                />
                <div
                  className="absolute border-2 border-white/90"
                  style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
                  onPointerDown={(event) => startMove('move', event)}
                  onPointerMove={moveCrop}
                  onPointerUp={() => { drag.current = null; }}
                >
                  {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                    <span
                      key={corner}
                      role="presentation"
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        startMove(corner, event);
                      }}
                      onPointerMove={moveCrop}
                      onPointerUp={() => { drag.current = null; }}
                      className="absolute size-7 rounded-full border-2 border-white bg-black/40"
                      style={{
                        left: corner.includes('w') ? -14 : undefined,
                        right: corner.includes('e') ? -14 : undefined,
                        top: corner.includes('n') ? -14 : undefined,
                        bottom: corner.includes('s') ? -14 : undefined,
                        cursor: 'nwse-resize',
                      }}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-none flex-col gap-2 border-t border-white/10 pb-[calc(var(--safe-area-bottom)+10px)] pt-2">
        {mode === 'draw' && (
          <>
            <div className="flex items-center gap-2 overflow-x-auto px-3">
              {COLORS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  aria-label={`Pen colour ${swatch}`}
                  aria-pressed={color === swatch}
                  onClick={() => setColor(swatch)}
                  className={`size-8 shrink-0 rounded-full border-2 ${color === swatch ? 'border-white' : 'border-white/25'}`}
                  style={{ background: swatch }}
                />
              ))}
              <span className="mx-1 h-6 w-px shrink-0 bg-white/20" />
              {[0.006, 0.014, 0.028].map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-label={`Brush ${Math.round(size * 1000)}`}
                  aria-pressed={brush === size}
                  onClick={() => setBrush(size)}
                  className={`grid size-8 shrink-0 place-items-center rounded-full border ${brush === size ? 'border-white' : 'border-white/25'}`}
                >
                  <span className="rounded-full bg-white" style={{ width: size * 420, height: size * 420 }} />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 px-3">
              <button
                type="button"
                disabled={strokes.length === 0}
                onClick={() => setStrokes((current) => current.slice(0, -1))}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm disabled:opacity-40"
              >
                <Undo2 size={15} aria-hidden="true" /> Undo
              </button>
              <button
                type="button"
                disabled={strokes.length === 0}
                onClick={() => setStrokes([])}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm disabled:opacity-40"
              >
                <Eraser size={15} aria-hidden="true" /> Clear
              </button>
              <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-white/60">
                <Pencil size={13} aria-hidden="true" /> Drag on the photo
              </span>
            </div>
          </>
        )}

        {mode === 'crop' && (
          <div className="flex items-center gap-2 overflow-x-auto px-3">
            {(['free', '1:1', '4:3', '16:9'] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={ratio === option}
                onClick={() => {
                  setRatio(option);
                  if (option === 'free') return;
                  const target = option === '1:1' ? 1 : option === '4:3' ? 4 / 3 : 16 / 9;
                  const photoRatio = (natural.w || 1) / (natural.h || 1);
                  const w = crop.w;
                  const h = Math.min(1 - crop.y, (w * photoRatio) / target);
                  setCrop({ ...crop, h });
                }}
                className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${ratio === option ? 'border-white bg-white text-black' : 'border-white/25 text-white/80'}`}
              >
                {option === 'free' ? 'Free' : option}
              </button>
            ))}
            <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-white/60">
              <CropIcon size={13} aria-hidden="true" /> Drag the corners
            </span>
          </div>
        )}

        {mode === 'edit' && (
          <>
            <div className="flex items-center gap-2 px-3">
              <button
                type="button"
                onClick={() => setRotation((value) => (value + 90) % 360)}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm"
              >
                <RotateCw size={15} aria-hidden="true" /> Rotate
              </button>
              <button
                type="button"
                aria-pressed={flipX}
                onClick={() => setFlipX((value) => !value)}
                className={`min-h-11 rounded-full px-4 text-sm ${flipX ? 'bg-white text-black' : 'bg-white/10'}`}
              >
                Flip
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void applyAdjustments()}
                className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm disabled:opacity-40"
              >
                <SlidersHorizontal size={15} aria-hidden="true" /> Apply
              </button>
            </div>
            <div className="grid gap-1 px-4">
              {([
                ['Brightness', brightness, setBrightness, 0.5, 1.6],
                ['Contrast', contrast, setContrast, 0.5, 1.8],
                ['Colour', saturate, setSaturate, 0, 2],
              ] as const).map(([label, value, setter, min, max]) => (
                <label key={label} className="flex items-center gap-3 text-xs text-white/70">
                  <span className="w-20 shrink-0">{label}</span>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={0.02}
                    value={value}
                    onChange={(event) => setter(Number(event.target.value))}
                    className="min-h-9 flex-1 accent-white"
                  />
                </label>
              ))}
            </div>
          </>
        )}

        {error && <p role="alert" className="px-3 text-xs text-red-400">{error}</p>}
      </div>
    </div>
  );
}

