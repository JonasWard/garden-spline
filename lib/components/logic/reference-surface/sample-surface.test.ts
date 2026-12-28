import { describe, expect, test } from 'bun:test';
import { Vector3 } from 'three';

import type { ReferenceSurface } from '../../types/reference-surface';
import { getDefaultControlPoints } from './base-compute';
import { buildDividedFaceEdgeGeometries, buildReferenceSurfaceMeshGeometry } from './renderer';
import { createReferenceSurfaceSampler } from './sample-surface';

const flat = (n: number, m: number, dX = 1.5, dY = 0.7): ReferenceSurface => {
  const base = { n, m, dX, dY };
  return { ...base, controlPoints: getDefaultControlPoints(base) };
};

/** Every point moved in x, y and z by a repeatable amount. */
const sculpted = (n: number, m: number): ReferenceSurface => {
  const surface = flat(n, m);
  surface.controlPoints.forEach((p, i) => p.add(new Vector3(Math.sin(i * 3) * 0.3, Math.cos(i * 5) * 0.2, Math.sin(i * 7))));
  return surface;
};

const at = (surface: ReferenceSurface, u: number, v: number) => {
  const position = new Vector3();
  const normal = new Vector3();
  createReferenceSurfaceSampler(surface)({ u, v }, position, normal);
  return { position, normal };
};

describe('reference surface', () => {
  test('an untouched grid stays flat and evenly spaced', () => {
    for (const [n, m] of [[1, 1], [2, 5], [12, 12]] as const) {
      for (const [s, t] of [[0, 0], [0.13, 0.9], [0.5, 0.5], [1, 1]] as const) {
        const { position, normal } = at(flat(n, m), s * n, t * m);
        expect(position.distanceTo(new Vector3((s - 0.5) * n * 1.5, (t - 0.5) * m * 0.7, 0))).toBeLessThan(1e-9);
        expect(normal.z).toBeCloseTo(1, 9);
      }
    }
  });

  test('the four corners sit on their control points', () => {
    const surface = sculpted(4, 3);
    for (const [i, j] of [[0, 0], [4, 0], [0, 3], [4, 3]] as const) {
      expect(at(surface, i, j).position.distanceTo(surface.controlPoints[j * 5 + i]!)).toBeLessThan(1e-9);
    }
  });

  test('normals match finite differences after points moved sideways', () => {
    const surface = sculpted(4, 3);
    const h = 1e-5;
    for (const [u, v] of [[0.4, 0.3], [1.7, 1.2], [3.1, 2.8]] as const) {
      const alongU = at(surface, u + h, v).position.sub(at(surface, u - h, v).position);
      const alongV = at(surface, u, v + h).position.sub(at(surface, u, v - h).position);
      expect(alongU.cross(alongV).normalize().dot(at(surface, u, v).normal)).toBeCloseTo(1, 7);
    }
  });

  test('there is no kink where two spans meet', () => {
    const surface = sculpted(4, 3);
    const h = 1e-5;
    const before = at(surface, 2, 1.4).position.sub(at(surface, 2 - h, 1.4).position).divideScalar(h);
    const after = at(surface, 2 + h, 1.4).position.sub(at(surface, 2, 1.4).position).divideScalar(h);
    expect(before.distanceTo(after)).toBeLessThan(1e-3);
  });

  test('the largest grid builds quickly', () => {
    const surface = sculpted(12, 12);
    buildDividedFaceEdgeGeometries(surface);
    const start = performance.now();
    buildDividedFaceEdgeGeometries(surface);
    expect(performance.now() - start).toBeLessThan(50);
    expect(buildReferenceSurfaceMeshGeometry(surface).getAttribute('position').count).toBe(193 * 193);
  });

  test('a wrong number of control points is rejected', () => {
    expect(() => createReferenceSurfaceSampler({ ...flat(2, 2), n: 3 })).toThrow();
  });
});
