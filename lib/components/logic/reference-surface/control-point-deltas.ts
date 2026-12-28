import { Vector3 } from 'three';

import { fitControlPoints } from './fit-surface';
import { createReferenceSurfaceSampler } from './sample-surface';
import { getShapeControlPoints } from './shapes';
import type { ShapeType } from '../../types/shape';
import type { ReferenceSurfaceBase } from '../../types/reference-surface';

/** Leaves room above any sensible move: fitted control points lie further out than the surface. */
export const CONTROL_POINT_DELTA_MAX = 20;
export const CONTROL_POINT_DELTA_PRECISION = 0.01;

const DELTA_EPS = CONTROL_POINT_DELTA_PRECISION * 0.5;

export type ControlPointDelta = { x: number; y: number; z: number };

/** `null` = vertex where the shape puts it. */
export type ControlPointDeltas = (ControlPointDelta | null)[];

export const controlPointCount = ({ n, m }: ReferenceSurfaceBase) => (n + 1) * (m + 1);

export const emptyControlPointDeltas = (base: ReferenceSurfaceBase): ControlPointDeltas =>
  Array.from({ length: controlPointCount(base) }, () => null);

const roundDelta = (v: number) =>
  Math.round(v / CONTROL_POINT_DELTA_PRECISION) * CONTROL_POINT_DELTA_PRECISION;

export const clampControlPointDelta = (delta: ControlPointDelta): ControlPointDelta => ({
  x: roundDelta(Math.max(-CONTROL_POINT_DELTA_MAX, Math.min(CONTROL_POINT_DELTA_MAX, delta.x))),
  y: roundDelta(Math.max(-CONTROL_POINT_DELTA_MAX, Math.min(CONTROL_POINT_DELTA_MAX, delta.y))),
  z: roundDelta(Math.max(-CONTROL_POINT_DELTA_MAX, Math.min(CONTROL_POINT_DELTA_MAX, delta.z)))
});

/** Rounded and limited move, or `null` when nothing is left of it. */
const toControlPointDelta = (move: Vector3): ControlPointDelta | null =>
  Math.max(Math.abs(move.x), Math.abs(move.y), Math.abs(move.z)) < DELTA_EPS ? null : clampControlPointDelta(move);

export const resolveControlPoints = (
  base: ReferenceSurfaceBase,
  shape: ShapeType,
  deltas: ControlPointDeltas
): Vector3[] => {
  const defaults = getShapeControlPoints(base, shape);
  if (deltas.length !== defaults.length) {
    throw new Error(`controlPointDeltas length ${deltas.length} !== ${defaults.length}`);
  }
  return defaults.map((d, i) => {
    const delta = deltas[i] ?? null;
    if (delta === null) return d.clone();
    return new Vector3(d.x + delta.x, d.y + delta.y, d.z + delta.z);
  });
};

export const absoluteToControlPointDeltas = (
  base: ReferenceSurfaceBase,
  shape: ShapeType,
  positions: Vector3[]
): ControlPointDeltas => {
  const defaults = getShapeControlPoints(base, shape);
  if (positions.length !== defaults.length) {
    throw new Error(`positions length ${positions.length} !== ${defaults.length}`);
  }
  return positions.map((p, i) => toControlPointDelta(p.clone().sub(defaults[i]!)));
};

/**
 * The same moves on another number of divisions. They form a smooth field of their own, independent of the shape
 * underneath. Fewer divisions can lose detail.
 */
export const refitControlPointDeltas = (
  from: ReferenceSurfaceBase,
  to: Pick<ReferenceSurfaceBase, 'n' | 'm'>,
  deltas: ControlPointDeltas
): ControlPointDeltas => {
  const moves = deltas.map((d) => (d ? new Vector3(d.x, d.y, d.z) : new Vector3()));
  const sampler = createReferenceSurfaceSampler({ ...from, controlPoints: moves });
  const normal = new Vector3();
  const targets = Array.from({ length: (to.n + 1) * (to.m + 1) }, (_, k) => {
    const move = new Vector3();
    const [i, j] = [k % (to.n + 1), Math.floor(k / (to.n + 1))];
    sampler({ u: (i / to.n) * from.n, v: (j / to.m) * from.m }, move, normal);
    return move;
  });
  return fitControlPoints(to, targets).map(toControlPointDelta);
};
