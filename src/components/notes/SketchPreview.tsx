import { PencilLine } from 'lucide-react';
import { bounds, type Stroke } from '../../services/whiteboardGeometry';

interface SketchPreviewProps {
  strokes: Stroke[];
  onEdit: () => void;
}

function path(points: Stroke['points']): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(' ');
}

export function SketchPreview({ strokes, onEdit }: SketchPreviewProps) {
  if (strokes.length === 0) return null;
  const points = strokes.flatMap((stroke) => stroke.points);
  if (points.length === 0) return null;
  const box = bounds(points);
  const padding = 18;
  const viewBox = [
    box.minX - padding,
    box.minY - padding,
    Math.max(1, box.maxX - box.minX + padding * 2),
    Math.max(1, box.maxY - box.minY + padding * 2),
  ].join(' ');

  return (
    <section aria-label="Saved sketch" className="mx-auto mb-4 w-full max-w-[680px] px-5">
      <div className="overflow-hidden rounded-2xl border border-[var(--og-border)] bg-[var(--og-surface)]">
        <div className="flex items-center gap-2 border-b border-[var(--og-border)] px-3 py-2">
          <PencilLine aria-hidden="true" size={15} className="text-[var(--og-accent)]" />
          <div className="min-w-0 flex-1">
            <h2 className="text-xs font-semibold">Sketch</h2>
            <p className="text-[10px] text-[var(--og-muted)]">{strokes.length} saved stroke{strokes.length === 1 ? '' : 's'}</p>
          </div>
          <button
            type="button"
            onClick={onEdit}
            className="min-h-11 rounded-xl border border-[var(--og-border)] px-3 text-xs font-medium text-[var(--og-text-2)] hover:bg-[var(--og-hover)]"
          >
            Edit sketch
          </button>
        </div>
        <div className="h-40 bg-[var(--og-surface-2)] p-3">
          <svg viewBox={viewBox} role="img" aria-label="Preview of the saved sketch" className="h-full w-full">
            {strokes.map((stroke, index) => (
              <path
                key={index}
                d={path(stroke.points)}
                fill="none"
                stroke={stroke.color}
                strokeWidth={stroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </svg>
        </div>
      </div>
    </section>
  );
}
