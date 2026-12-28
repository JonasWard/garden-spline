import { Vector3 } from 'three';

import type { ReferenceSurface } from '../../types/reference-surface';
import { fitControlPoints } from './fit-surface';
import { createReferenceSurfaceSampler } from './sample-surface';

/** 0 at both ends and 1 in the middle. */
export const bow = (t: number): number => 4 * t * (1 - t);

/**
 * The three heights that describe a shell on its four corners. Each has a bulge that is 1 where that height is
 * measured and 0 at the corners and at the other two, so they can be changed one at a time.
 */
const HEIGHTS = {
  middle: { places: [[0.5, 0.5]], bulge: (s: number, t: number) => bow(s) * bow(t) },
  ends: { places: [[0.5, 0], [0.5, 1]], bulge: (s: number, t: number) => bow(s) * (1 - bow(t)) },
  sides: { places: [[0, 0.5], [1, 0.5]], bulge: (s: number, t: number) => (1 - bow(s)) * bow(t) }
} as const;

export type HeightName = keyof typeof HEIGHTS;

const averageZ = (surface: ReferenceSurface, places: readonly (readonly [number, number])[]): number => {
  const sampler = createReferenceSurfaceSampler(surface);
  const position = new Vector3();
  const normal = new Vector3();
  return places.reduce((sum, [s, t]) => {
    sampler({ u: s * surface.n, v: t * surface.m }, position, normal);
    return sum + position.z / places.length;
  }, 0);
};

/** Height on the surface above its corners (m); the average where it is measured on two edges. */
export const getHeight = (surface: ReferenceSurface, name: HeightName): number =>
  averageZ(surface, HEIGHTS[name].places) - averageZ(surface, [[0, 0], [1, 0], [0, 1], [1, 1]]);

/** Control points with one height changed; whatever else was sculpted stays. Needs two divisions each way. */
export const setHeight = (surface: ReferenceSurface, name: HeightName, height: number): Vector3[] => {
  const { n, m, controlPoints } = surface;
  const bulge = fitControlPoints(
    surface,
    controlPoints.map((_, k) => new Vector3(0, 0, HEIGHTS[name].bulge((k % (n + 1)) / n, Math.floor(k / (n + 1)) / m)))
  );
  const amount = (height - getHeight(surface, name)) / getHeight({ ...surface, controlPoints: bulge }, name);
  return controlPoints.map((p, k) => p.clone().addScaledVector(bulge[k]!, amount));
};
