import { Vector2 } from 'three';
import { ReferenceSurfaceBase } from '../../types/reference-surface';
import { AxisLine, AxisRay } from '../../types/axis';
import {
  areParallelOrAntiParallel,
  evaluateFiniteLineAt,
  evaluateParameterAt,
  getPointsOnInfiniteLineInRange,
  InfiniteLine2D,
  infiniteLineIntersection,
  lineInfineLineIntersection2D
} from '../geometry/line2d';
import { isPointInside } from '../geometry/polygon2d';
import { getUVBottomLeft, getUVCorners, getUVTopRight } from '../reference-surface/base-compute';

/** Shorter lines are rounding leftovers, not beams (m). */
const MIN_LINE_LENGTH = 1e-6;

export const makeInfiniteLine2d = (origin: Vector2, direction: Vector2): InfiniteLine2D => ({ origin, direction });

export const getUVBoxAxisLimits = (rS: ReferenceSurfaceBase) => ({
  xMin: makeInfiniteLine2d(getUVBottomLeft(rS), new Vector2(1, 0)),
  xMax: makeInfiniteLine2d(getUVTopRight(rS), new Vector2(1, 0)),
  yMin: makeInfiniteLine2d(getUVBottomLeft(rS), new Vector2(0, 1)),
  yMax: makeInfiniteLine2d(getUVTopRight(rS), new Vector2(0, 1))
});

export const getOriginsForAxisRayInUVBox = (axisRay: AxisRay, rS: ReferenceSurfaceBase): Vector2[] => {
  // intersect an infinite line through every of the corners and the direction of the axis ray with the infinite line defined by the spacing direction
  // evaluate along the spacing direction line
  const corners = getUVCorners(rS);
  const spacingDirectionLine = makeInfiniteLine2d(axisRay.origin, axisRay.spacingDirection);
  const infiniteLines = corners.map((c) => makeInfiniteLine2d(c, axisRay.direction));
  const evaluationResults = infiniteLines.map((line) => infiniteLineIntersection(line, spacingDirectionLine)![1]);

  const startT = Math.min(...evaluationResults);
  const endT = Math.max(...evaluationResults);

  return getPointsOnInfiniteLineInRange(spacingDirectionLine, [startT, endT]);
};

/** Method to find all the infinite lines that are described by the axis ray */
export const findInfiniteLine2dForAxisRayInUVBox = (axisRay: AxisRay, rS: ReferenceSurfaceBase): InfiniteLine2D[] =>
  getOriginsForAxisRayInUVBox(axisRay, rS).map((point) => makeInfiniteLine2d(point, axisRay.direction));

const getTrimmedInfiniteLineBetweenLines = (
  line: InfiniteLine2D,
  limits: [InfiniteLine2D, InfiniteLine2D]
): AxisLine | null => {
  const iR0 = infiniteLineIntersection(line, limits[0]);
  const iR1 = infiniteLineIntersection(line, limits[1]);
  if (iR0 === null || iR1 === null) return null;
  // sort intersection t[0]
  return [iR0[0], iR1[0]].sort((a, b) => a - b).map((t) => evaluateParameterAt(line, t)) as AxisLine;
};

const getTrimmedAxisLineBetweenLines = (
  [start, end]: AxisLine,
  limits: [InfiniteLine2D, InfiniteLine2D]
): AxisLine[] => {
  const i0 = lineInfineLineIntersection2D({ start, end }, limits[0]);
  const i1 = lineInfineLineIntersection2D({ start, end }, limits[1]);
  if (i0 && i1) return [[i0, i1]];
  const i = i0 ?? i1;
  if (i)
    return [
      [start, i],
      [i, end]
    ];
  return [[start, end]];
};

/** Whether laths lying exactly on an edge are always kept, or decided by rounding as in published links. */
export type EdgeRule = 'keep' | 'as-published';

const lineIsInUVBox = ([start, end]: AxisLine, rS: ReferenceSurfaceBase, edgeRule: EdgeRule): boolean => {
  if (edgeRule === 'as-published') return isPointInside(getUVCorners(rS), evaluateFiniteLineAt({ start, end }, 0.5)!);
  const { x, y } = start.clone().add(end).multiplyScalar(0.5);
  const { x: maxX, y: maxY } = getUVTopRight(rS);
  return Math.abs(x) < maxX + MIN_LINE_LENGTH && Math.abs(y) < maxY + MIN_LINE_LENGTH;
};

export const populateUVBox = (axis: AxisRay, rS: ReferenceSurfaceBase, edgeRule: EdgeRule): AxisLine[] => {
  const infiniteLines = findInfiniteLine2dForAxisRayInUVBox(axis, rS);
  const uvBoxLimits = getUVBoxAxisLimits(rS);

  const xLimits = [uvBoxLimits.xMin, uvBoxLimits.xMax] as [InfiniteLine2D, InfiniteLine2D];
  const yLimits = [uvBoxLimits.yMin, uvBoxLimits.yMax] as [InfiniteLine2D, InfiniteLine2D];

  // either trim with x and y or x or y
  const axisLines: AxisLine[] = [];
  for (const iLine of infiniteLines) {
    const xParallel = areParallelOrAntiParallel(iLine, uvBoxLimits.xMin);
    const yParallel = areParallelOrAntiParallel(iLine, uvBoxLimits.yMin);
    if (!xParallel && !yParallel) {
      // return getTrimmedInfiniteLineBetweenLines(line, xLimits);
      const initialIntersection = getTrimmedInfiniteLineBetweenLines(iLine, xLimits);
      if (initialIntersection) axisLines.push(...getTrimmedAxisLineBetweenLines(initialIntersection, yLimits));
    } else if (xParallel) {
      const r = getTrimmedInfiniteLineBetweenLines(iLine, yLimits);
      if (r) axisLines.push(r);
    } else if (yParallel) {
      const r = getTrimmedInfiniteLineBetweenLines(iLine, xLimits);
      if (r) axisLines.push(r);
    }
  }

  // drop lines outside the uv box, and the empty leftovers of lines that only touch a corner
  return axisLines.filter((line) => line[0].distanceTo(line[1]) > MIN_LINE_LENGTH && lineIsInUVBox(line, rS, edgeRule));
};
