import { Vector2 } from 'three';

import { type AxisRay, type AxisType, PATTERN_FIT_MIN_MAX } from '../../types/axis';
import type { ReferenceSurfaceBase } from '../../types/reference-surface';
import { getDepth, getWidth } from '../reference-surface/base-compute';
import { getBaseAxisRays } from './base-compute';
import type { EdgeRule } from './populate-uv-box';

/** Height of one repeat for a repeat one unit wide: rows of the triangular grid are closer together. */
const REPEAT_HEIGHT: Record<AxisType['type'], number> = { tri: Math.sqrt(3) / 2, hex: Math.sqrt(3) / 2, quad: 1, octagonal: 1 };

/**
 * Where the pattern starts, measured from a corner, so that laths end on a crossing at every edge.
 * Triangular is the exception: every second lengthwise lath ends between two crossings.
 */
const startShift = (axis: AxisType): Vector2 => {
  switch (axis.type) {
    case 'tri':
      return new Vector2(0, 0);
    case 'hex':
      return new Vector2(0.25, 0);
    case 'quad':
    case 'octagonal': {
      const half = axis.relativeSize / (axis.relativeSize + 1) / 2;
      return new Vector2(half, half);
    }
  }
};

export type FittedRepeats = {
  across: number;
  along: number;
  /** Repeat depth relative to its regular proportion: 1.05 is stretched by 5%. */
  stretch: number;
};

/** Repeats actually used by a fitted pattern, or `null` when the pattern is sized in metres. */
export const getFittedRepeats = (axis: AxisType, surface: ReferenceSurfaceBase): FittedRepeats | null => {
  if (!axis.fit) return null;
  const { across } = axis.fit;
  const regularDepth = (getWidth(surface) / across) * REPEAT_HEIGHT[axis.type];
  // Limited to what a link can store; very long surfaces then get stretched cells.
  const { min, max } = PATTERN_FIT_MIN_MAX;
  const along = Math.max(min, Math.min(max, axis.fit.along ?? Math.round(getDepth(surface) / regularDepth)));
  return { across, along, stretch: getDepth(surface) / along / regularDepth };
};

export type PatternLayout = {
  rays: AxisRay[];
  /** Area to fill, in the units of `rays`. */
  area: ReferenceSurfaceBase;
  /** Metres per unit of `rays`, in x and y. */
  scale: Vector2;
  edgeRule: EdgeRule;
};

/** Base rays with the area they fill: metres as they are, or whole repeats stretched onto the surface. */
export const getPatternLayout = (axis: AxisType, surface: ReferenceSurfaceBase): PatternLayout => {
  const fitted = getFittedRepeats(axis, surface);
  if (!fitted) return { rays: getBaseAxisRays(axis), area: surface, scale: new Vector2(1, 1), edgeRule: 'as-published' };

  const { n, m } = surface;
  const width = fitted.across;
  const depth = fitted.along * REPEAT_HEIGHT[axis.type];
  const start = startShift(axis).sub(new Vector2(width / 2, depth / 2));
  return {
    rays: getBaseAxisRays({ ...axis, globalSize: 1 }).map((ray) => ({ ...ray, origin: ray.origin.clone().add(start) })),
    area: { n, m, dX: width / n, dY: depth / m },
    scale: new Vector2((n * surface.dX) / width, (m * surface.dY) / depth),
    edgeRule: 'keep'
  };
};
