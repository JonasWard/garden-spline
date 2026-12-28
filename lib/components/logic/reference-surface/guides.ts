import { Vector3 } from 'three';

import type { ReferenceSurface } from '../../types/reference-surface';
import { fitControlPoints, resample } from './fit-surface';

/**
 * Guides are a coarse grid on the surface: left edge, crown and right edge, at up to five places along it. A smooth
 * change needs about two divisions per guide; with fewer, lifting one pushes the surface beside it down.
 */
const guideGrid = ({ n, m }: ReferenceSurface) => ({
  n: Math.min(n, 2),
  m: Math.min(Math.max(Math.floor(m / 2), 1), 4)
});

/** Read from the surface whenever they are needed; designs never store them. */
export const getGuides = (surface: ReferenceSurface): Vector3[] => resample(surface, guideGrid(surface));

/** Shares of the left edge, crown and right edge at `s` across. Always 1 together, so equal moves shift everything. */
const across = (s: number, spans: number): number[] =>
  spans === 1 ? [1 - s, s] : [(1 - s) * (1 - 2 * s), 4 * s * (1 - s), s * (2 * s - 1)];

/** Share of a guide row at a distance of `d` rows: fades out before the next one, without dipping below zero. */
const along = (d: number): number => (d < 1 ? (1 - d) * (1 - d) * (1 + 2 * d) : 0);

/** Rounds of correction: where guides lie between control points, the first attempt is only close. */
const ROUNDS = 6;

/** Control points after moving one guide, with a smooth change around it and the other guides in place. */
export const moveGuide = (surface: ReferenceSurface, index: number, to: Vector3, mirror: boolean): Vector3[] => {
  const { n, m } = surface;
  const grid = guideGrid(surface);
  const wanted = getGuides(surface);
  const move = to.clone().sub(wanted[index]!);
  if (mirror) {
    const opposite = index + grid.n - 2 * (index % (grid.n + 1));
    if (opposite === index) move.setX(0);
    else wanted[opposite]!.add(move.clone().setX(-move.x));
  }
  wanted[index]!.add(move);

  let points = surface.controlPoints;
  for (let round = 0; round < ROUNDS; round++) {
    const reached = getGuides({ ...surface, controlPoints: points });
    const missing = wanted.map((guide, k) => guide.clone().sub(reached[k]!));
    const change = points.map((_, k) => {
      const shares = across((k % (n + 1)) / n, grid.n);
      const row = (Math.floor(k / (n + 1)) / m) * grid.m;
      return missing.reduce((sum, miss, g) => {
        const share = shares[g % (grid.n + 1)]! * along(Math.abs(row - Math.floor(g / (grid.n + 1))));
        return sum.addScaledVector(miss, share);
      }, new Vector3());
    });
    const changePoints = fitControlPoints(surface, change);
    points = points.map((p, k) => p.clone().add(changePoints[k]!));
  }
  return points;
};
