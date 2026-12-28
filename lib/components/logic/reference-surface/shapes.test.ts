import { describe, expect, test } from 'bun:test';
import { Vector3 } from 'three';

import type { ReferenceSurfaceBase } from '../../types/reference-surface';
import { DEFAULT_SHAPES, FLAT_SHAPE, getMinimumDivisions, type ShapeType } from '../../types/shape';
import { getDefaultControlPoints } from './base-compute';
import { emptyControlPointDeltas, resolveControlPoints } from './control-point-deltas';
import { createReferenceSurfaceSampler } from './sample-surface';
import { getShapeControlPoints } from './shapes';

const WIDTH = 8;
const DEPTH = 6;

/** Every number of divisions the shape allows. */
const divisionsFor = (shape: ShapeType): ReferenceSurfaceBase[] => {
  const min = getMinimumDivisions(shape);
  const bases: ReferenceSurfaceBase[] = [];
  for (let n = min.n; n <= 12; n++) {
    for (let m = min.m; m <= 12; m++) bases.push({ n, m, dX: WIDTH / n, dY: DEPTH / m });
  }
  return bases;
};

const sample = (base: ReferenceSurfaceBase, shape: ShapeType) => {
  const sampler = createReferenceSurfaceSampler({ ...base, controlPoints: getShapeControlPoints(base, shape) });
  const at = (s: number, t: number) => {
    const p = new Vector3();
    sampler({ u: s * base.n, v: t * base.m }, p, new Vector3());
    return p;
  };
  const all = Array.from({ length: 41 * 41 }, (_, k) => at((k % 41) / 40, Math.floor(k / 41) / 40));
  return { at, top: Math.max(...all.map((p) => p.z)), bottom: Math.min(...all.map((p) => p.z)) };
};

describe('starting shapes', () => {
  test('flat is the plain grid', () => {
    const base = { n: 3, m: 2, dX: 1, dY: 2 };
    expect(getShapeControlPoints(base, FLAT_SHAPE)).toEqual(getDefaultControlPoints(base));
  });

  for (const shape of [
    ...Object.values(DEFAULT_SHAPES).filter((s) => s.type !== 'flat'),
    { type: 'dome', height: 3, opening: 0 },
    { type: 'dome', height: 3, opening: 3 },
    { type: 'arch', height: 3, opening: 1.2 },
    { type: 'wave', height: 0.5, count: 3 }
  ] as Exclude<ShapeType, { type: 'flat' }>[]) {
    test(`${JSON.stringify(shape)} has the requested height and stands on the ground`, () => {
      for (const base of divisionsFor(shape)) {
        const { top, bottom } = sample(base, shape);
        expect(Math.abs(top - shape.height)).toBeLessThan(0.01);
        expect(Math.abs(bottom)).toBeLessThan(0.01);
      }
    });
  }

  test('openings have the requested height', () => {
    for (const shape of [{ type: 'dome', height: 3, opening: 2 }, { type: 'arch', height: 3, opening: 1.2 }] as const) {
      for (const base of divisionsFor(shape)) {
        const { at } = sample(base, shape);
        expect(at(0.5, 0).z).toBeCloseTo(shape.opening, 6);
        expect(at(0.5, 1).z).toBeCloseTo(shape.opening, 6);
        if (shape.type === 'dome') expect(at(0, 0.5).z).toBeCloseTo(shape.opening, 6);
      }
    }
  });

  test('width and depth are kept', () => {
    for (const shape of Object.values(DEFAULT_SHAPES)) {
      for (const base of divisionsFor(shape)) {
        const { at } = sample(base, shape);
        expect(at(0, 0).setZ(0).distanceTo(new Vector3(-WIDTH / 2, -DEPTH / 2, 0))).toBeLessThan(1e-9);
        expect(at(1, 1).setZ(0).distanceTo(new Vector3(WIDTH / 2, DEPTH / 2, 0))).toBeLessThan(1e-9);
      }
    }
  });

  test('manual moves stay on top when the height changes', () => {
    const base = { n: 4, m: 4, dX: 2, dY: 1.5 };
    const deltas = emptyControlPointDeltas(base);
    deltas[7] = { x: 0.5, y: -0.25, z: 1 };
    for (const height of [2, 5]) {
      const shape: ShapeType = { type: 'dome', height, opening: 1 };
      const moved = resolveControlPoints(base, shape, deltas)[7]!.sub(getShapeControlPoints(base, shape)[7]!);
      expect(moved.distanceTo(new Vector3(0.5, -0.25, 1))).toBeLessThan(1e-9);
    }
  });
});
