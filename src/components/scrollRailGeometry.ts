export interface RailMetrics {
  top: number;
  height: number;
  right: number;
  maxScroll: number;
  progress: number;
  thumbRatio: number;
}

export interface RailGeometry {
  trackHeight: number;
  thumbHeight: number;
  thumbTop: number;
  travel: number;
}

export const RAIL_INSET = 6;
export const MIN_THUMB = 40;

/**
 * Turn scroll metrics into pixel geometry for the rail. The thumb never gets
 * smaller than a comfortable target, so a 2000-file list still has something
 * you can grab.
 */
export function railGeometry(metrics: RailMetrics): RailGeometry {
  const trackHeight = Math.max(1, metrics.height - RAIL_INSET * 2);
  const thumbHeight = Math.min(trackHeight, Math.max(MIN_THUMB, trackHeight * metrics.thumbRatio));
  const travel = Math.max(0, trackHeight - thumbHeight);
  return {
    trackHeight,
    thumbHeight,
    travel,
    thumbTop: RAIL_INSET + metrics.progress * travel,
  };
}
