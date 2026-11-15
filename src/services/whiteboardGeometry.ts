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
export function isClosedPath(points: StrokePoint[], tolerance = 0.24): boolean {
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

/* ------------------------------------------------------------------ *
 * Ink recognition: turns a rough freehand stroke into a deliberately
 * drawn one. Closed loops become primitives, open strokes become clean
 * polylines (which is what makes a scribbled A, Z, L, V or X snap into
 * the letter it was meant to be), and anything curved is smoothed.
 * ------------------------------------------------------------------ */

export type InkKind =
  | 'circle'
  | 'ellipse'
  | 'rectangle'
  | 'triangle'
  | 'polygon'
  | 'line'
  | 'polyline'
  | 'curve';

export interface InkRecognition {
  kind: InkKind;
  closed: boolean;
  confidence: number;
  vertices: StrokePoint[];
  shape: StrokePoint[];
}

/** Uniform arc-length resampling, so later math is independent of drawing speed. */
export function resample(points: StrokePoint[], count = 64): StrokePoint[] {
  if (points.length < 2) return points.slice();
  const total = pathLength(points);
  if (total === 0) return [{ ...points[0] }];
  const step = total / (count - 1);
  const result: StrokePoint[] = [{ ...points[0] }];
  let travelled = 0;
  let index = 1;
  while (index < points.length && result.length < count) {
    const previous = points[index - 1];
    const current = points[index];
    const segment = distance(previous, current);
    if (travelled + segment >= step * result.length) {
      const ratio = (step * result.length - travelled) / (segment || 1);
      result.push({
        x: previous.x + (current.x - previous.x) * ratio,
        y: previous.y + (current.y - previous.y) * ratio,
      });
    } else {
      travelled += segment;
      index += 1;
    }
  }
  while (result.length < count) result.push({ ...points[points.length - 1] });
  return result;
}

function perpendicularDistance(point: StrokePoint, start: StrokePoint, end: StrokePoint): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return distance(point, start);
  return Math.abs(dy * point.x - dx * point.y + end.x * start.y - end.y * start.x) / length;
}

/** Ramer–Douglas–Peucker: keeps the vertices a person actually meant to draw. */
export function simplify(points: StrokePoint[], epsilon: number): StrokePoint[] {
  if (points.length < 3) return points.slice();
  let worst = 0;
  let worstIndex = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const deviation = perpendicularDistance(points[index], points[0], points[points.length - 1]);
    if (deviation > worst) {
      worst = deviation;
      worstIndex = index;
    }
  }
  if (worst <= epsilon) return [points[0], points[points.length - 1]];
  const before = simplify(points.slice(0, worstIndex + 1), epsilon);
  const after = simplify(points.slice(worstIndex), epsilon);
  return [...before.slice(0, -1), ...after];
}

function angleBetween(a: StrokePoint, b: StrokePoint, c: StrokePoint): number {
  const first = Math.atan2(b.y - a.y, b.x - a.x);
  const second = Math.atan2(c.y - b.y, c.x - b.x);
  let delta = Math.abs(second - first);
  if (delta > Math.PI) delta = 2 * Math.PI - delta;
  return delta;
}

/** Rotated ellipse fit via PCA of the centred points. */
export function fitEllipse(points: StrokePoint[]): {
  center: StrokePoint;
  radiusX: number;
  radiusY: number;
  angle: number;
  confidence: number;
} {
  const center = {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const point of points) {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let major = 0;
  let minor = 0;
  for (const point of points) {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    major += (dx * cos + dy * sin) ** 2;
    minor += (-dx * sin + dy * cos) ** 2;
  }
  const radiusX = Math.sqrt((2 * major) / points.length);
  const radiusY = Math.sqrt((2 * minor) / points.length);
  if (radiusX === 0 || radiusY === 0) {
    return { center, radiusX, radiusY, angle, confidence: 0 };
  }
  let error = 0;
  for (const point of points) {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    const u = (dx * cos + dy * sin) / radiusX;
    const v = (-dx * sin + dy * cos) / radiusY;
    error += Math.abs(Math.hypot(u, v) - 1);
  }
  return {
    center,
    radiusX,
    radiusY,
    angle,
    confidence: Math.max(0, 1 - error / points.length),
  };
}

function ellipsePoints(center: StrokePoint, radiusX: number, radiusY: number, angle: number, count = 64): StrokePoint[] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return Array.from({ length: count + 1 }, (_, index) => {
    const theta = (2 * Math.PI * index) / count;
    const x = radiusX * Math.cos(theta);
    const y = radiusY * Math.sin(theta);
    return { x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos };
  });
}

/** Catmull–Rom spline sampling: the "drawn by a steady hand" curve. */
export function smoothPoints(points: StrokePoint[], samplesPerSegment = 8, closed = false): StrokePoint[] {
  if (points.length < 3) return points.slice();
  const control = closed ? [...points, points[0], points[1]] : points;
  const result: StrokePoint[] = [];
  const start = closed ? 0 : 0;
  const end = closed ? points.length : control.length - 1;
  for (let index = start; index < end; index += 1) {
    const p0 = control[index === 0 ? (closed ? control.length - 1 : 0) : index - 1];
    const p1 = control[index];
    const p2 = control[index + 1];
    const p3 = control[index + 2] ?? p2;
    for (let step = 0; step < samplesPerSegment; step += 1) {
      const t = step / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      result.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  result.push({ ...(closed ? points[0] : points[points.length - 1]) });
  return result;
}

function closeLoop(points: StrokePoint[]): StrokePoint[] {
  if (points.length === 0) return points;
  const first = points[0];
  const last = points[points.length - 1];
  return distance(first, last) < 0.5 ? points : [...points, { ...first }];
}

/** The sharpest direction change at a vertex, in radians. Polylines have corners. */
function cornerSharpness(vertices: StrokePoint[]): number {
  if (vertices.length < 3) return 0;
  const closed = distance(vertices[0], vertices[vertices.length - 1]) < 0.5;
  const points = closed ? vertices.slice(0, -1) : vertices;
  if (points.length < 3) return 0;
  let sharpest = 0;
  const count = points.length;
  const last = closed ? count - 1 : count - 2;
  for (let index = 1; index <= last; index += 1) {
    const next = points[closed ? (index + 1) % count : index + 1];
    if (!next) break;
    sharpest = Math.max(sharpest, angleBetween(points[index - 1], points[index], next));
  }
  return sharpest;
}

/** Nudges near-horizontal and near-vertical segments onto the exact axis. */
function regularizeSegments(vertices: StrokePoint[], tolerance = 0.16): StrokePoint[] {
  const result = vertices.map((point) => ({ ...point }));
  for (let index = 1; index < result.length; index += 1) {
    const start = result[index - 1];
    const end = result[index];
    const dx = Math.abs(end.x - start.x);
    const dy = Math.abs(end.y - start.y);
    if (dy < dx * tolerance) {
      const y = (start.y + end.y) / 2;
      start.y = y;
      end.y = y;
    } else if (dx < dy * tolerance) {
      const x = (start.x + end.x) / 2;
      start.x = x;
      end.x = x;
    }
  }
  return result;
}

function closedVertices(points: StrokePoint[], epsilon: number): StrokePoint[] {
  const loop = closeLoop(points);
  const simplified = simplify(loop, epsilon);
  const withoutDuplicate = simplified.slice(0, -1);
  return closeLoop(withoutDuplicate);
}

export function recognizeInk(stroke: Stroke): InkRecognition | null {
  const points = stroke.points;
  if (points.length < 4) return null;
  const box = bounds(points);
  const diagonal = Math.hypot(box.maxX - box.minX, box.maxY - box.minY);
  if (diagonal < 14) return null;

  const closed = isClosedPath(points);
  // RDP tolerance around 1/35 of the shape keeps real corners while dropping
  // finger jitter (Ramer's own guidance: tolerance from noise, not from size
  // alone; this fraction is the practical translation for ink).
  const epsilon = diagonal * 0.03;
  const sampled = resample(points, 64);

  if (closed) {
    const vertices = closedVertices(points, epsilon);
    const corners = vertices.length - 1;

    if (corners === 3) {
      return { kind: 'triangle', closed: true, confidence: 0.85, vertices, shape: vertices };
    }
    if (corners === 4) {
      const angles = vertices.slice(0, -1).map((vertex, index) => {
        const previous = vertices[(index + 3) % 4];
        const next = vertices[(index + 1) % 4];
        return angleBetween(previous, vertex, next);
      });
      const rightAngles = angles.filter((angle) => angle > 1.2 && angle < 1.95).length;
      if (rightAngles >= 3) {
        return {
          kind: 'rectangle',
          closed: true,
          confidence: 0.85,
          vertices,
          shape: rectangleCorners(points),
        };
      }
      return { kind: 'polygon', closed: true, confidence: 0.8, vertices, shape: vertices };
    }

    // A loop with many gentle corners is a circle, not an n-gon. Rough loops
    // often simplify to four or five vertices, so an unmistakable ellipse fit
    // has to win before those become rectangles and polygons.
    const ellipse = fitEllipse(sampled);
    const ratio = Math.min(ellipse.radiusX, ellipse.radiusY) / Math.max(ellipse.radiusX, ellipse.radiusY, 1);
    const gentlyDrawn = cornerSharpness(vertices) < 1.15;
    if (ellipse.confidence > 0.9 && corners <= 6 && gentlyDrawn) {
      const rounded = ratio > 0.78;
      return {
        kind: rounded ? 'circle' : 'ellipse',
        closed: true,
        confidence: ellipse.confidence,
        vertices,
        shape: ellipsePoints(ellipse.center, ellipse.radiusX, ellipse.radiusY, rounded ? 0 : ellipse.angle),
      };
    }
    if (ellipse.confidence > 0.86 && (corners < 5 || gentlyDrawn)) {
      const rounded = ratio > 0.78;
      return {
        kind: rounded ? 'circle' : 'ellipse',
        closed: true,
        confidence: ellipse.confidence,
        vertices,
        shape: ellipsePoints(ellipse.center, ellipse.radiusX, ellipse.radiusY, rounded ? 0 : ellipse.angle),
      };
    }
    if (corners >= 5 && corners <= 10) {
      return { kind: 'polygon', closed: true, confidence: 0.75, vertices, shape: vertices };
    }
    return {
      kind: 'curve',
      closed: true,
      confidence: 0.5,
      vertices,
      shape: smoothPoints(resample(points, 16), 6, true),
    };
  }

  const vertices = simplify(resample(points, 48), epsilon);
  if (vertices.length <= 2) {
    return {
      kind: 'line',
      closed: false,
      confidence: 0.9,
      vertices: [points[0], points[points.length - 1]],
      shape: [points[0], points[points.length - 1]],
    };
  }
  // Sharp corners mean a letter or angular drawing; gentle ones mean a curve
  // like C, S or U, which looks best smoothed.
  if (cornerSharpness(vertices) > 1.05) {
    const crisp = regularizeSegments(vertices);
    return { kind: 'polyline', closed: false, confidence: 0.8, vertices, shape: crisp };
  }
  return {
    kind: 'curve',
    closed: false,
    confidence: 0.7,
    vertices,
    shape: smoothPoints(resample(points, 14), 7, false),
  };
}

export type InkCleanMode = 'shape' | 'smooth';

/**
 * Rebuilds one stroke. `shape` snaps it to a geometric primitive or a crisp
 * polyline (letters), `smooth` keeps the hand but steadies the line.
 */
export function cleanInk(stroke: Stroke, mode: InkCleanMode = 'shape'): Stroke {
  if (stroke.points.length < 3) return stroke;
  if (mode === 'smooth') {
    const loop = isClosedPath(stroke.points);
    return { ...stroke, points: smoothPoints(resample(stroke.points, loop ? 16 : 24), 6, loop) };
  }

  const recognition = recognizeInk(stroke);
  if (!recognition) {
    return { ...stroke, points: smoothPoints(resample(stroke.points, 24), 5, false) };
  }
  return { ...stroke, points: recognition.shape };
}

export function cleanStrokes(
  strokes: Stroke[],
  mode: InkCleanMode = 'shape',
  targetIndex?: number | null,
): { strokes: Stroke[]; changed: number } {
  let changed = 0;
  const next = strokes.map((stroke, index) => {
    if (targetIndex != null && index !== targetIndex) return stroke;
    const cleaned = cleanInk(stroke, mode);
    if (cleaned.points.length !== stroke.points.length || cleaned.points !== stroke.points) changed += 1;
    return cleaned;
  });
  return { strokes: next, changed };
}

/** Shortest distance from a point to a stroke, for tap selection and erasing. */
export function distanceToStroke(point: StrokePoint, stroke: Stroke): number {
  let best = Number.POSITIVE_INFINITY;
  for (let index = 1; index < stroke.points.length; index += 1) {
    const start = stroke.points[index - 1];
    const end = stroke.points[index];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    const ratio = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
    best = Math.min(best, Math.hypot(point.x - (start.x + dx * ratio), point.y - (start.y + dy * ratio)));
  }
  return best;
}

export { pathLength };