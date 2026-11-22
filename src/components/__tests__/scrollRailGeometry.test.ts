import { describe, expect, it } from 'vitest';
import { MIN_THUMB, railGeometry, type RailMetrics } from '../scrollRailGeometry';

function metrics(overrides: Partial<RailMetrics> = {}): RailMetrics {
  return {
    top: 0,
    height: 600,
    right: 0,
    maxScroll: 4000,
    progress: 0,
    thumbRatio: 600 / 4600,
    ...overrides,
  };
}

describe('railGeometry', () => {
  it('draws the thumb at the top of the track at the start of the list', () => {
    const geometry = railGeometry(metrics());
    expect(geometry.thumbTop).toBe(6);
  });

  it('keeps a grabbable thumb on a list of thousands of files', () => {
    const geometry = railGeometry(metrics({ thumbRatio: 0.002, maxScroll: 300000 }));
    expect(geometry.thumbHeight).toBe(MIN_THUMB);
  });

  it('keeps the thumb inside the track at the end of the list', () => {
    const geometry = railGeometry(metrics({ progress: 1 }));
    expect(geometry.thumbTop + geometry.thumbHeight).toBeLessThanOrEqual(600 - 6 + 0.001);
  });

  it('gives the thumb half the track when half the content is visible', () => {
    const geometry = railGeometry(metrics({ thumbRatio: 0.5, progress: 0.5 }));
    expect(geometry.thumbHeight).toBeCloseTo(geometry.trackHeight / 2);
    expect(geometry.thumbTop).toBeCloseTo(6 + geometry.travel / 2);
  });
});
