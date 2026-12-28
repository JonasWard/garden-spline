import { describe, expect, test } from 'bun:test';

import { type AxisLine, type AxisType, DEFAULT_AXIS_BASES } from '../../types/axis';
import { getFittedRepeats } from './pattern-layout';
import { getAxisStackGroups } from './stack-group';

const SURFACES = [
  { n: 5, m: 5, dX: 1.5, dY: 1.5 },
  { n: 7, m: 3, dX: 10 / 7, dY: 4.01 / 3 },
  { n: 3, m: 11, dX: 1.1, dY: 0.37 }
];
const FITS = [1, 2, 3, 6, 7, 13, 30].flatMap((across) => [null, 1, 4, 5].map((along) => ({ across, along })));

const touches = ([a, b]: AxisLine, x: number, y: number): boolean => {
  const d = b.clone().sub(a);
  const t = ((x - a.x) * d.x + (y - a.y) * d.y) / d.lengthSq();
  return t > -1e-6 && t < 1 + 1e-6 && Math.hypot(a.x + d.x * t - x, a.y + d.y * t - y) < 1e-6;
};

/** Every combination of surface and fit, with its laths. */
const layouts = (defaults: AxisType, relativeSize = 1) =>
  SURFACES.flatMap((surface) =>
    FITS.map((fit) => {
      const axis = { ...defaults, ...('relativeSize' in defaults && { relativeSize }), fit } as AxisType;
      return { surface, fit, laths: getAxisStackGroups(axis, surface).flatMap((g) => g.lines) };
    })
  );

const shareOnCrossing = (laths: AxisLine[]): number => {
  const ends = laths.flatMap(([a, b], i) => [a, b].map((p) => ({ p, i })));
  return ends.filter(({ p, i }) => laths.some((lath, j) => j !== i && touches(lath, p.x, p.y))).length / ends.length;
};

describe('fitted patterns', () => {
  for (const type of ['quad', 'hex', 'octagonal'] as const) {
    test(`every ${type} lath ends on a crossing`, () => {
      for (const relativeSize of type === 'hex' ? [1] : [0.3, 1, 2.5]) {
        for (const { laths } of layouts(DEFAULT_AXIS_BASES[type], relativeSize)) expect(shareOnCrossing(laths)).toBe(1);
      }
    });
  }

  test('most triangular laths end on a crossing', () => {
    for (const { laths, fit } of layouts(DEFAULT_AXIS_BASES.tri)) {
      if (fit.across >= 6 && fit.along === null) expect(shareOnCrossing(laths)).toBeGreaterThanOrEqual(0.8);
    }
  });

  test('laths stay on the surface, without empty or repeated ones', () => {
    for (const defaults of Object.values(DEFAULT_AXIS_BASES)) {
      for (const { surface, laths } of layouts(defaults)) {
        const keys = laths.map((l) => l.map((p) => `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)}`).sort().join('|'));
        expect(new Set(keys).size).toBe(laths.length);
        for (const p of laths.flat()) {
          expect(Math.abs(p.x)).toBeLessThan((surface.n * surface.dX) / 2 + 1e-6);
          expect(Math.abs(p.y)).toBeLessThan((surface.m * surface.dY) / 2 + 1e-6);
        }
        for (const [a, b] of laths) expect(a.distanceTo(b)).toBeGreaterThan(1e-6);
      }
    }
  });

  test('opposite edges are treated alike', () => {
    for (const { surface, laths } of layouts(DEFAULT_AXIS_BASES.quad)) {
      const halfWidth = (surface.n * surface.dX) / 2;
      for (const side of [-halfWidth, halfWidth]) {
        expect(laths.filter(([a, b]) => Math.abs(a.x - side) < 1e-6 && Math.abs(b.x - side) < 1e-6).length).toBe(1);
      }
    }
  });

  test('the second count stays within what a link can store', () => {
    const narrow = { n: 1, m: 10, dX: 2, dY: 2 };
    const { along, stretch } = getFittedRepeats({ ...DEFAULT_AXIS_BASES.quad, fit: { across: 30, along: null } }, narrow)!;
    expect(along).toBe(200);
    expect(stretch).toBeCloseTo(1.5, 6);
  });

  test('the second count keeps cells regular, unless it is set by hand', () => {
    const square = { n: 5, m: 5, dX: 1.5, dY: 1.5 };
    for (const defaults of Object.values(DEFAULT_AXIS_BASES)) {
      for (let across = 6; across <= 40; across++) {
        const { stretch } = getFittedRepeats({ ...defaults, fit: { across, along: null } }, square)!;
        expect(Math.abs(stretch - 1)).toBeLessThan(0.15);
      }
    }
    expect(getFittedRepeats({ ...DEFAULT_AXIS_BASES.quad, fit: { across: 6, along: 3 } }, square)).toEqual({ across: 6, along: 3, stretch: 2 });
  });
});
