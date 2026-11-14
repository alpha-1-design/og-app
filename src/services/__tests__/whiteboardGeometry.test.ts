import { describe, expect, it } from 'vitest';
import {
  guessShape,
  isClosedPath,
  rectangleCorners,
  snapStrokes,
  type Stroke,
} from '../whiteboardGeometry';

const circlePoints = (cx: number, cy: number, r: number, noise = 0) =>
  Array.from({ length: 40 }, (_, index) => {
    const theta = (2 * Math.PI * index) / 40;
    return { x: cx + r * Math.cos(theta) + (noise ? (index % 3) - 1 : 0), y: cy + r * Math.sin(theta) + (noise ? (index % 2) : 0) };
  });

const strokeOf = (points: Array<{ x: number; y: number }>): Stroke => ({ points, color: '#111', width: 2 });

/** Densifies a corner path into a freehand-looking stroke with slight wobble. */
const handPath = (corners: Array<{ x: number; y: number }>, perEdge = 8) =>
  corners.slice(0, -1).flatMap((corner, edgeIndex) => {
    const next = corners[edgeIndex + 1];
    return Array.from({ length: perEdge }, (_, step) => ({
      x: corner.x + ((next.x - corner.x) * step) / perEdge,
      y: corner.y + ((next.y - corner.y) * step) / perEdge,
    }));
  }).concat([corners[corners.length - 1]]);

describe('isClosedPath', () => {
  it('detects loops whose ends meet', () => {
    expect(isClosedPath(circlePoints(50, 50, 30))).toBe(true);
    expect(isClosedPath([{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }])).toBe(false);
  });
});

describe('guessShape', () => {
  it('recognizes a noisy circle as a circle', () => {
    expect(guessShape(strokeOf(circlePoints(60, 60, 25, 1)))?.kind).toBe('circle');
  });

  it('recognizes a freehand rectangle as a rectangle', () => {
    const corners = [
      { x: 10, y: 10 },
      { x: 90, y: 12 },
      { x: 92, y: 70 },
      { x: 12, y: 68 },
      { x: 10, y: 10 },
    ];
    expect(guessShape(strokeOf(handPath(corners)))?.kind).toBe('rectangle');
  });

  it('recognizes a straight stroke as a line', () => {
    const points = Array.from({ length: 20 }, (_, index) => ({ x: index * 4, y: index * 2 }));
    expect(guessShape(strokeOf(points))?.kind).toBe('line');
  });

  it('returns null for scribbles', () => {
    const points = Array.from({ length: 30 }, (_, index) => ({ x: index * 7, y: (index * index) % 53 }));
    expect(guessShape(strokeOf(points))).toBeNull();
  });
});

describe('snapStrokes', () => {
  it('replaces rectangles with exact corners', () => {
    const corners = [
      { x: 10, y: 10 },
      { x: 90, y: 12 },
      { x: 92, y: 70 },
      { x: 12, y: 68 },
      { x: 10, y: 10 },
    ];
    const hand = strokeOf(handPath(corners));
    const { strokes, snapped } = snapStrokes([hand]);
    expect(snapped).toBe(1);
    expect(strokes[0].points).toHaveLength(5);
    expect(rectangleCorners(hand.points)).toEqual(strokes[0].points);
  });

  it('leaves unrecognized strokes untouched', () => {
    const scribble = strokeOf(Array.from({ length: 30 }, (_, index) => ({ x: index * 7, y: (index * index) % 53 })));
    const { snapped } = snapStrokes([scribble]);
    expect(snapped).toBe(0);
  });
});