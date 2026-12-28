import { Vector3 } from 'three';

import type { ReferenceSurface, ReferenceSurfaceBase } from '../../types/reference-surface';
import { getDepth, getSpacing, getWidth } from './base-compute';
import { absoluteToControlPointDeltas, type ControlPointDeltas } from './control-point-deltas';
import { createReferenceSurfaceSampler } from './sample-surface';

/** Control points of the spline through `targets`: ends stay, and `(P₋₁ + 4P + P₊₁) / 6` equals each target between. */
const fitLine = (targets: Vector3[]): Vector3[] => {
  const last = targets.length - 1;
  const points = targets.map((p) => p.clone());
  if (last < 2) return points;

  // Thomas algorithm for the constant 1-4-1 system of the inner points
  const factor: number[] = [0];
  for (let i = 1; i < last; i++) {
    const pivot = 4 - factor[i - 1]!;
    factor.push(1 / pivot);
    const rhs = targets[i]!.clone().multiplyScalar(6).sub(points[i - 1]!);
    if (i === last - 1) rhs.sub(targets[last]!);
    points[i]!.copy(rhs.divideScalar(pivot));
  }
  for (let i = last - 2; i > 0; i--) points[i]!.addScaledVector(points[i + 1]!, -factor[i]!);
  return points;
};

/** Control points of the surface that passes through `targets`, one per grid place, row by row. */
export const fitControlPoints = ({ n, m }: Pick<ReferenceSurfaceBase, 'n' | 'm'>, targets: Vector3[]): Vector3[] => {
  const columns = n + 1;
  const rows = Array.from({ length: m + 1 }, (_, j) => fitLine(targets.slice(j * columns, (j + 1) * columns)));
  const fitted = Array.from({ length: columns }, (_, i) => fitLine(rows.map((row) => row[i]!)));
  return targets.map((_, k) => fitted[k % columns]![Math.floor(k / columns)]!);
};

/** Same overall size and shape on another number of divisions. Fewer divisions can lose detail. */
export const changeDivisions = (
  surface: ReferenceSurface,
  { n, m }: Pick<ReferenceSurfaceBase, 'n' | 'm'>
): { base: ReferenceSurfaceBase; deltas: ControlPointDeltas } => {
  const base = { n, m, dX: getSpacing(getWidth(surface), n), dY: getSpacing(getDepth(surface), m) };
  const sampler = createReferenceSurfaceSampler(surface);
  const normal = new Vector3();
  const targets = Array.from({ length: (n + 1) * (m + 1) }, (_, k) => {
    const position = new Vector3();
    const [i, j] = [k % (n + 1), Math.floor(k / (n + 1))];
    sampler({ u: (i / n) * surface.n, v: (j / m) * surface.m }, position, normal);
    return position;
  });
  return { base, deltas: absoluteToControlPointDeltas(base, fitControlPoints(base, targets)) };
};
