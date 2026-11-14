export interface StrokePoint {
  x: number;
  y: number;
}

export interface Stroke {
  points: StrokePoint[];
  color: string;
  width: number;
}

export type ShapeKind = 'line' | 'circle' | 'rectangle';

const distance = (a: StrokePoint, b: StrokePoint): number => Math.hypot(a.x - b.x, a.y - b.y);

export const bounds = (points: StrokePoint[]) => ({
  minX: Math.min(...points.map((point) => point.x)),
  maxX: Math.max(...points.map((point) => point.x)),
  minY: Math.min(...points.map((point) => point.y)),
  maxY: Math.max(...points.map((point) => point.y)),
});

const pathLength = (points: StrokePoint[]): number =>
  points.reduce((total, point, index) => (index === 0 ? 0 : total + distance(points[index - 1], point)), 0);

/** Closed when the ends meet within a fraction of the bounding box diagonal. */
export function isClosedPath(points: StrokePoint[], tolerance = 0.15): boolean {
  if (points.length < 5) return false;
  const box = bounds(points);
  const diagonal = Math.hypot(box.maxX - box.minX, box.maxY - box.minY);
  if (diagonal === 0) return false;
  return distance(points[0], points[points.length - 1]) <= diagonal * tolerance;
}

export function fitLine(points: StrokePoint[]): { angle: number; residual: number } {
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const point of points) {
    sxx += (point.x - meanX) ** 2;
    syy += (point.y - meanY) ** 2;
    sxy += (point.x - meanX) * (point.y - meanY);
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const vx = -uy;
  const vy = ux;
  const projections = points.map((point) => (point.x - meanX) * ux + (point.y - meanY) * uy);
  const deviations = points.map((point) => (point.x - meanX) * vx + (point.y - meanY) * vy);
  const span = Math.max(...projections) - Math.min(...projections);
  const spread = Math.sqrt(deviations.reduce((sum, value) => sum + value * value, 0) / deviations.length);
  return { angle, residual: span > 0 ? spread / span : 0 };
}

export function fitCircle(points: StrokePoint[]): { center: StrokePoint; radius: number; confidence: number } {
  const center = {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
  const radii = points.map((point) => distance(point, center));
  const radius = radii.reduce((sum, value) => sum + value, 0) / radii.length;
  const variance = radii.reduce((sum, value) => sum + (value - radius) ** 2, 0) / radii.length;
  const coefficientOfVariation = radius > 0 ? Math.sqrt(variance) / radius : 1;
  return { center, radius, confidence: Math.max(0, 1 - coefficientOfVariation) };
}

/** Fraction of consecutive segments whose direction change is below the straight threshold. */
function straightFraction(points: StrokePoint[], threshold = 0.12): number {
  if (points.length < 3) return 0;
  let straight = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const before = Math.atan2(points[index].y - points[index - 1].y, points[index].x - points[index - 1].x);
    const after = Math.atan2(points[index + 1].y - points[index].y, points[index + 1].x - points[index].x);
    let delta = Math.abs(after - before);
    if (delta > Math.PI) delta = 2 * Math.PI - delta;
    if (delta < threshold) straight += 1;
  }
  return straight / (points.length - 2);
}

export function rectangleCorners(points: StrokePoint[]): StrokePoint[] {
  const box = bounds(points);
  return [
    { x: box.minX, y: box.minY },
    { x: box.maxX, y: box.minY },
    { x: box.maxX, y: box.maxY },
    { x: box.minX, y: box.maxY },
    { x: box.minX, y: box.minY },
  ];
}

export interface ShapeGuess {
  kind: ShapeKind;
  confidence: number;
}

export function guessShape(stroke: Stroke): ShapeGuess | null {
  const points = stroke.points;
  if (points.length < 4) return null;
  const box = bounds(points);
  const size = Math.hypot(box.maxX - box.minX, box.maxY - box.minY);
  if (size < 12) return null;

  const closed = isClosedPath(points);
  if (!closed) {
    const line = fitLine(points);
    return line.residual < 0.08 && straightFraction(points) > 0.7
      ? { kind: 'line', confidence: 1 - line.residual }
      : null;
  }

  const circle = fitCircle(points);
  if (straightFraction(points) > 0.5) return { kind: 'rectangle', confidence: straightFraction(points) };
  if (circle.confidence > 0.85) return { kind: 'circle', confidence: circle.confidence };
  return null;
}

/** Rebuilds a stroke using the recognized primitive's exact geometry. */
export function snapStroke(stroke: Stroke): Stroke {
  const guess = guessShape(stroke);
  if (!guess || guess.confidence < 0.6) return stroke;
  const points = stroke.points;

  if (guess.kind === 'line') {
    return { ...stroke, points: [points[0], points[points.length - 1]] };
  }
  if (guess.kind === 'circle') {
    const { center, radius } = fitCircle(points);
    const samples = 48;
    return {
      ...stroke,
      points: Array.from({ length: samples }, (_, index) => {
        const theta = (2 * Math.PI * index) / samples;
        return { x: center.x + radius * Math.cos(theta), y: center.y + radius * Math.sin(theta) };
      }),
    };
  }
  return { ...stroke, points: rectangleCorners(points) };
}

export function snapStrokes(strokes: Stroke[]): { strokes: Stroke[]; snapped: number } {
  let snapped = 0;
  const next = strokes.map((stroke) => {
    const fixed = snapStroke(stroke);
    if (fixed !== stroke) snapped += 1;
    return fixed;
  });
  return { strokes: next, snapped };
}

export { pathLength };