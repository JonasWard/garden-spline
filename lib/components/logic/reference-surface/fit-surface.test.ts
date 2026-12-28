import { expect, test } from 'bun:test';
import { Vector3 } from 'three';

import type { ReferenceSurface } from '../../types/reference-surface';
import { getDefaultControlPoints, getDepth, getWidth } from './base-compute';
import { FLAT_SHAPE } from '../../types/shape';
import { absoluteToControlPointDeltas, refitControlPointDeltas, resolveControlPoints } from './control-point-deltas';
import { fitControlPoints } from './fit-surface';
import { createReferenceSurfaceSampler } from './sample-surface';

const at = (surface: ReferenceSurface, s: number, t: number) => {
  const position = new Vector3();
  createReferenceSurfaceSampler(surface)({ u: s * surface.n, v: t * surface.m }, position, new Vector3());
  return position;
};

const sculpted = (n: number, m: number): ReferenceSurface => {
  const base = { n, m, dX: 7.5 / n, dY: 6.1 / m };
  const controlPoints = getDefaultControlPoints(base);
  controlPoints.forEach((p, i) => p.add(new Vector3(Math.sin(i * 3) * 0.3, Math.cos(i * 5) * 0.2, Math.sin(i * 7) * 2)));
  return { ...base, controlPoints };
};

/** The same surface on other divisions, as the page does it: new spacing, refitted moves. */
const onDivisions = (surface: ReferenceSurface, n: number, m: number): ReferenceSurface => {
  const base = { n, m, dX: getWidth(surface) / n, dY: getDepth(surface) / m };
  const deltas = refitControlPointDeltas(surface, base, absoluteToControlPointDeltas(surface, FLAT_SHAPE, surface.controlPoints));
  return { ...base, controlPoints: resolveControlPoints(base, FLAT_SHAPE, deltas) };
};

test('the fitted surface passes through every given position', () => {
  for (const [n, m] of [[1, 1], [2, 1], [3, 2], [12, 12]] as const) {
    const { controlPoints: targets, ...base } = sculpted(n, m);
    const surface = { ...base, controlPoints: fitControlPoints(base, targets) };
    targets.forEach((target, k) => {
      expect(at(surface, (k % (n + 1)) / n, Math.floor(k / (n + 1)) / m).distanceTo(target)).toBeLessThan(1e-9);
    });
  }
});

test('doubling the divisions keeps size and shape', () => {
  for (const [n, m] of [[1, 1], [3, 2], [5, 5], [6, 6]] as const) {
    const before = sculpted(n, m);
    const after = onDivisions(before, n * 2, m * 2);
    expect([getWidth(after), getDepth(after)]).toEqual([7.5, 6.1]);
    for (let s = 0; s <= 1; s += 0.05) {
      for (let t = 0; t <= 1; t += 0.05) expect(at(after, s, t).distanceTo(at(before, s, t))).toBeLessThan(0.01);
    }
  }
});

test('any other number of divisions keeps the footprint and the corners', () => {
  const before = sculpted(5, 4);
  for (const [n, m] of [[4, 4], [7, 3], [1, 1], [12, 11]] as const) {
    const after = onDivisions(before, n, m);
    expect([getWidth(after), getDepth(after)]).toEqual([7.5, 6.1]);
    for (const [s, t] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      expect(at(after, s, t).distanceTo(at(before, s, t))).toBeLessThan(0.01);
    }
  }
});
