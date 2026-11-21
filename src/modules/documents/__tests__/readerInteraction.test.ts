import { describe, expect, it } from 'vitest';
import {
  canPanHorizontally,
  clampPage,
  fitScaleFor,
  isEdgeTurn,
  isTurnCommitted,
  pageTurnStyle,
} from '../readerInteraction';

describe('fitScaleFor', () => {
  it('fits the whole sheet by default', () => {
    expect(fitScaleFor(1000, 2000, 400, 600, 'page')).toBeCloseTo(0.3, 3);
  });

  it('fits only the width when width mode is selected', () => {
    expect(fitScaleFor(1000, 2000, 400, 600, 'width')).toBeCloseTo(0.4, 3);
  });

  it('guards empty measurements', () => {
    expect(fitScaleFor(0, 0, 400, 600, 'page')).toBe(1);
  });
});

describe('page gesture helpers', () => {
  it('clamps pages into the document', () => {
    expect(clampPage(0, 12)).toBe(1);
    expect(clampPage(99, 12)).toBe(12);
  });

  it('treats edge strips as page-turn zones', () => {
    expect(isEdgeTurn(0.1)).toBe(true);
    expect(isEdgeTurn(0.5)).toBe(false);
    expect(isEdgeTurn(0.9)).toBe(true);
  });

  it('pans a zoomed page until the scroll edge', () => {
    expect(canPanHorizontally(10, 500, -50)).toBe(true);
    expect(canPanHorizontally(10, 500, 40)).toBe(false);
    expect(canPanHorizontally(0, 0, -40)).toBe(false);
  });

  it('commits a turn only after a deliberate drag', () => {
    expect(isTurnCommitted(20, 400)).toBe(false);
    expect(isTurnCommitted(80, 400)).toBe(true);
  });
});

describe('pageTurnStyle', () => {
  it('has no transition while following the finger', () => {
    const style = pageTurnStyle({ direction: 1, dx: -100, dragging: true, target: 2 }, 400);
    expect(style.transition).toBe('none');
    expect(style.transformOrigin).toBe('left center');
    expect(style.transform).toContain('rotateY(-');
    expect(style.fold).toContain('linear-gradient(90deg');
  });

  it('mirrors the hinge for a backward turn', () => {
    const style = pageTurnStyle({ direction: -1, dx: 100, dragging: false, target: 1 }, 400);
    expect(style.transformOrigin).toBe('right center');
    expect(style.transition).toContain('380ms');
    expect(style.fold).toContain('linear-gradient(270deg');
  });
});
