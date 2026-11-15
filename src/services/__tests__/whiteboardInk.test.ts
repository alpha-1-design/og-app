import { describe, expect, it } from 'vitest';
import {
  cleanInk,
  cleanStrokes,
  distanceToStroke,
  recognizeInk,
  type Stroke,
} from '../whiteboardGeometry';

const strokeOf = (points: Array<{ x: number; y: number }>, width = 3): Stroke => ({
  points,
  color: '#111',
  width,
});

/** A wobbly freehand pass through the given corners. */
const handPath = (corners: Array<{ x: number; y: number }>, perEdge = 12) =>
  corners.slice(0, -1).flatMap((corner, edgeIndex) => {
    const next = corners[edgeIndex + 1];
    return Array.from({ length: perEdge }, (_, step) => ({
      x: corner.x + ((next.x - corner.x) * step) / perEdge + (step % 2 ? 0.9 : -0.7),
      y: corner.y + ((next.y - corner.y) * step) / perEdge + (step % 3 ? -0.6 : 0.8),
    }));
  }).concat([corners[corners.length - 1]]);

const zCorners = [
  { x: 30, y: 20 },
  { x: 120, y: 22 },
  { x: 32, y: 110 },
  { x: 122, y: 108 },
];

describe('recognizeInk', () => {
  it('reads a rough Z as a straight polyline with four corners', () => {
    const recognition = recognizeInk(strokeOf(handPath(zCorners)));
    expect(recognition?.kind).toBe('polyline');
    expect(recognition?.closed).toBe(false);
    expect(recognition?.shape).toHaveLength(4);
  });

  it('keeps each cleaned Z segment perfectly straight', () => {
    const cleaned = cleanInk(strokeOf(handPath(zCorners)), 'shape');
    expect(cleaned.points).toHaveLength(4);
    const first = cleaned.points[0];
    const second = cleaned.points[1];
    // No intermediate wobble is left between the corners.
    expect(Math.abs(second.y - first.y)).toBeLessThan(4);
  });

  it('reads a closed triangle as three exact corners', () => {
    const corners = [
      { x: 60, y: 20 },
      { x: 110, y: 100 },
      { x: 10, y: 100 },
      { x: 60, y: 20 },
    ];
    const recognition = recognizeInk(strokeOf(handPath(corners)));
    expect(recognition?.kind).toBe('triangle');
    expect(recognition?.shape).toHaveLength(4);
  });

  it('reads a loop as a full ellipse, not a polygon', () => {
    const loop = Array.from({ length: 60 }, (_, index) => {
      const theta = (2 * Math.PI * index) / 59;
      return { x: 80 + 45 * Math.cos(theta), y: 80 + 42 * Math.sin(theta) };
    });
    const recognition = recognizeInk(strokeOf(loop));
    expect(recognition?.kind).toBe('circle');
    expect(recognition?.shape.length).toBeGreaterThan(40);
  });

  it('closes a rough loop with a visible gap and keeps it round', () => {
    const loop = Array.from({ length: 56 }, (_, index) => {
      const theta = (2 * Math.PI * index) / 60;
      return {
        x: 100 + 50 * Math.cos(theta) + (index % 2 ? 2.4 : -1.8),
        y: 100 + 44 * Math.sin(theta) + (index % 3 ? 1.2 : -2),
      };
    });
    const recognition = recognizeInk(strokeOf(loop));
    expect(['circle', 'ellipse']).toContain(recognition?.kind);
    expect(recognition?.closed).toBe(true);
  });

  it('still reads a wobbly rectangle as a rectangle', () => {
    const corners = [
      { x: 20, y: 20 },
      { x: 150, y: 26 },
      { x: 146, y: 128 },
      { x: 24, y: 122 },
      { x: 20, y: 20 },
    ];
    expect(recognizeInk(strokeOf(handPath(corners)))?.kind).toBe('rectangle');
  });

  it('treats a curved open stroke as a curve to smooth', () => {
    const cShape = Array.from({ length: 40 }, (_, index) => {
      const theta = Math.PI * 0.6 + (Math.PI * 1.4 * index) / 39;
      return { x: 90 + 50 * Math.cos(theta), y: 90 + 50 * Math.sin(theta) };
    });
    expect(recognizeInk(strokeOf(cShape))?.kind).toBe('curve');
  });
});

describe('cleanInk', () => {
  it('smoothes without changing the stroke identity', () => {
    const hand = strokeOf(handPath(zCorners), 6);
    const smoothed = cleanInk(hand, 'smooth');
    expect(smoothed.width).toBe(6);
    expect(smoothed.color).toBe('#111');
    expect(smoothed.points.length).toBeGreaterThan(4);
  });

  it('cleans only the selected stroke', () => {
    const z = strokeOf(handPath(zCorners));
    const circle = strokeOf(
      Array.from({ length: 50 }, (_, index) => {
        const theta = (2 * Math.PI * index) / 49;
        return { x: 200 + 30 * Math.cos(theta), y: 200 + 30 * Math.sin(theta) };
      }),
    );
    const { strokes, changed } = cleanStrokes([z, circle], 'shape', 0);
    expect(changed).toBe(1);
    expect(strokes[0].points).toHaveLength(4);
    expect(strokes[1]).toBe(circle);
  });
});

describe('distanceToStroke', () => {
  it('measures against the segment, not just the vertices', () => {
    const line = strokeOf([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]);
    expect(distanceToStroke({ x: 50, y: 6 }, line)).toBeCloseTo(6, 5);
    expect(distanceToStroke({ x: 50, y: 40 }, line)).toBeCloseTo(40, 5);
  });
});
