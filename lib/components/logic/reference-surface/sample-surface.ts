import { Vector3 } from 'three';

import type { ReferenceSurface } from '../../types/reference-surface';

/** Position on the control grid: `u` in `[0, n]` along columns, `v` in `[0, m]` along rows. */
export type GridUv = { u: number; v: number };

export type SurfaceSampler = (uv: GridUv, position: Vector3, normal: Vector3) => void;

type Weights = [number, number, number, number];

export const assertControlPointCount = ({ n, m, controlPoints }: ReferenceSurface): void => {
  const expected = (n + 1) * (m + 1);
  if (n < 1 || m < 1 || controlPoints.length !== expected) {
    throw new Error(`reference surface: ${controlPoints.length} control points for a ${n}×${m} grid (expected ${expected})`);
  }
};

/** Span index and local parameter in `[0, 1]`; values outside the grid are moved to its edge. */
const locate = (t: number, spans: number): [number, number] => {
  const clamped = Math.max(0, Math.min(spans, t));
  const span = Math.min(Math.floor(clamped), spans - 1);
  return [span, clamped - span];
};

const setWeights = (t: number, value: Weights, slope: Weights): void => {
  const s = 1 - t;
  value[0] = (s * s * s) / 6;
  value[1] = (3 * t * t * t - 6 * t * t + 4) / 6;
  value[2] = (3 * s * s * s - 6 * s * s + 4) / 6;
  value[3] = (t * t * t) / 6;
  slope[0] = (-s * s) / 2;
  slope[1] = (3 * t * t - 4 * t) / 2;
  slope[2] = (4 * s - 3 * s * s) / 2;
  slope[3] = (t * t) / 2;
};

/**
 * Control net with one extra row and column on every side, mirrored through the border (`2·P0 − P1`).
 * The surface then starts and ends exactly on the border, and passes through the four corners.
 */
const extendNet = ({ n, m, controlPoints }: ReferenceSurface): Vector3[] => {
  const point = (i: number, j: number): Vector3 => {
    if (i < 0) return point(0, j).clone().multiplyScalar(2).sub(point(1, j));
    if (i > n) return point(n, j).clone().multiplyScalar(2).sub(point(n - 1, j));
    if (j < 0) return point(i, 0).clone().multiplyScalar(2).sub(point(i, 1));
    if (j > m) return point(i, m).clone().multiplyScalar(2).sub(point(i, m - 1));
    return controlPoints[j * (n + 1) + i]!;
  };
  return Array.from({ length: (n + 3) * (m + 3) }, (_, k) => point((k % (n + 3)) - 1, Math.floor(k / (n + 3)) - 1));
};

/** Uniform bicubic B-spline through the control grid: smooth in x, y and z, at constant cost per sample. */
export const createReferenceSurfaceSampler = (surface: ReferenceSurface): SurfaceSampler => {
  assertControlPointCount(surface);
  const { n, m } = surface;
  const net = extendNet(surface);
  const wu: Weights = [0, 0, 0, 0];
  const wv: Weights = [0, 0, 0, 0];
  const du: Weights = [0, 0, 0, 0];
  const dv: Weights = [0, 0, 0, 0];
  const tangentU = new Vector3();
  const tangentV = new Vector3();

  return ({ u, v }, position, normal) => {
    const [i, tu] = locate(u, n);
    const [j, tv] = locate(v, m);
    setWeights(tu, wu, du);
    setWeights(tv, wv, dv);

    position.set(0, 0, 0);
    tangentU.set(0, 0, 0);
    tangentV.set(0, 0, 0);
    for (let b = 0; b < 4; b++) {
      for (let a = 0; a < 4; a++) {
        const p = net[(j + b) * (n + 3) + i + a]!;
        position.addScaledVector(p, wu[a]! * wv[b]!);
        tangentU.addScaledVector(p, du[a]! * wv[b]!);
        tangentV.addScaledVector(p, wu[a]! * dv[b]!);
      }
    }

    normal.crossVectors(tangentU, tangentV);
    if (normal.lengthSq() < 1e-20) normal.set(0, 0, 1);
    else normal.normalize();
  };
};
