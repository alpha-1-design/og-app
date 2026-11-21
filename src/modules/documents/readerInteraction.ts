import type { ReaderFitMode } from './readerThemes';

export interface ReaderTurn {
  direction: 1 | -1;
  /** Live horizontal displacement from the finger, in CSS pixels. */
  dx: number;
  dragging: boolean;
  target: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Fit scales are multipliers over a PDF viewport at scale 1. Page fit is the
 * default: a full sheet fits both axes, with just enough breathing room for
 * the page shadow. Width fit keeps the old behaviour for people who prefer to
 * scroll vertically through a page.
 */
export function fitScaleFor(
  baseWidth: number,
  baseHeight: number,
  viewWidth: number,
  viewHeight: number,
  mode: ReaderFitMode,
): number {
  if (!baseWidth || !baseHeight || viewWidth <= 0 || viewHeight <= 0) return 1;
  const widthScale = viewWidth / baseWidth;
  if (mode === 'width') return clamp(widthScale, 0.12, 4);
  return clamp(Math.min(widthScale, viewHeight / baseHeight), 0.12, 4);
}

export function clampPage(page: number, numPages: number): number {
  if (numPages < 1) return 1;
  return clamp(Math.round(page), 1, numPages);
}

/** Edge strips always turn pages, even when a zoomed page can pan. */
export function isEdgeTurn(ratio: number, zone = 0.18): boolean {
  return ratio <= zone || ratio >= 1 - zone;
}

/** A zoomed page pans until it reaches the edge, then the gesture turns it. */
export function canPanHorizontally(
  scrollLeft: number,
  maxScroll: number,
  dx: number,
): boolean {
  if (maxScroll <= 2) return false;
  const target = scrollLeft - dx;
  return target >= -1 && target <= maxScroll + 1;
}

export function turnThreshold(pageWidth: number): number {
  return clamp(pageWidth * 0.16, 42, 76);
}

export function isTurnCommitted(dx: number, pageWidth: number): boolean {
  return Math.abs(dx) >= turnThreshold(pageWidth);
}

export interface PageTurnStyle {
  transform: string;
  transformOrigin: string;
  transition: string;
  fold: string;
  brightness: number;
}

/**
 * CSS for a page that follows the finger. Forward turns hinge on the left
 * edge so the right edge travels with a leftward drag; backward turns mirror
 * that. The transition is removed while dragging, so motion is 1:1 with touch.
 */
export function pageTurnStyle(turn: ReaderTurn, pageWidth: number): PageTurnStyle {
  const progress = clamp(Math.abs(turn.dx) / Math.max(1, pageWidth * 0.78), 0, 1);
  const eased = progress * progress * (3 - 2 * progress);
  const travel = turn.dx * (turn.dragging ? 0.82 : 0.94);
  const rotate = -turn.direction * eased * 68;
  const fadeStart = Math.round((1 - eased) * 100);
  const foldAlpha = (eased * 0.26).toFixed(3);

  return {
    transform: `translate3d(${travel.toFixed(1)}px, 0, ${(eased * 18).toFixed(1)}px) rotateY(${rotate.toFixed(1)}deg) scaleX(${(1 - eased * 0.04).toFixed(3)})`,
    transformOrigin: turn.direction === 1 ? 'left center' : 'right center',
    transition: turn.dragging
      ? 'none'
      : 'transform 380ms cubic-bezier(0.22, 0.61, 0.36, 1)',
    fold:
      turn.direction === 1
        ? `linear-gradient(90deg, transparent ${fadeStart}%, rgba(20, 13, 4, ${foldAlpha}) 100%)`
        : `linear-gradient(270deg, transparent ${fadeStart}%, rgba(20, 13, 4, ${foldAlpha}) 100%)`,
    brightness: 1 - eased * 0.12,
  };
}
