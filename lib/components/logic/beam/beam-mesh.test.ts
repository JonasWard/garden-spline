import { describe, expect, test } from 'bun:test';
import { type BufferGeometry, Vector3 } from 'three';

import { type AxisType, DEFAULT_AXIS_BASES } from '../../types/axis';
import type { BeamType } from '../../types/beam';
import type { ReferenceSurface } from '../../types/reference-surface';
import { getAxisStackGroups } from '../axis/stack-group';
import { countBeams } from '../export/count-beams';
import { getDefaultControlPoints } from '../reference-surface/base-compute';
import { buildAxisBeamBufferGeometry } from './renderer';

const surface = (n = 3, m = 2): ReferenceSurface => {
  const base = { n, m, dX: 1.5, dY: 1.5 };
  const controlPoints = getDefaultControlPoints(base);
  controlPoints.forEach((p, i) => p.setZ(Math.sin(i * 2) * 0.5));
  return { ...base, controlPoints };
};

const PATTERNS = Object.keys(DEFAULT_AXIS_BASES) as AxisType['type'][];
const SIZES = [0.3, 0.5, 1, 1.5, 3];
const axisOf = (type: AxisType['type'], globalSize: number) => ({ ...DEFAULT_AXIS_BASES[type], globalSize }) as AxisType;

const BEAMS: BeamType[] = [
  { type: 'inline', width: 0.05, height: 0.04 },
  { type: 'stack', width: 0.05, height: 0.04, count: 2, up: false }
];

/** Undirected edges by position with their use count per direction, plus the enclosed volume. */
const inspect = (geometry: BufferGeometry) => {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const corner = (k: number) => new Vector3().fromBufferAttribute(position, index ? index.getX(k) : k);
  const key = (p: Vector3) => p.toArray().map((x) => x.toFixed(5)).join();
  const balance = new Map<string, number>();
  let volume = 0;
  for (let k = 0; k < (index?.count ?? position.count); k += 3) {
    const triangle = [corner(k), corner(k + 1), corner(k + 2)] as const;
    volume += triangle[0].dot(triangle[1].clone().cross(triangle[2])) / 6;
    const keys = triangle.map(key);
    for (let e = 0; e < 3; e++) {
      const [a, b] = [keys[e]!, keys[(e + 1) % 3]!];
      const edge = a < b ? `${a}|${b}` : `${b}|${a}`;
      balance.set(edge, (balance.get(edge) ?? 0) + (a < b ? 1 : -1));
    }
  }
  return { open: [...balance.values()].filter((v) => v !== 0).length, volume };
};

describe('beam mesh', () => {
  for (const beam of BEAMS) {
    test(`${beam.type} beams are closed and face outward`, () => {
      const { open, volume } = inspect(buildAxisBeamBufferGeometry(axisOf('tri', 1), surface(), beam));
      expect(open).toBe(0);
      expect(volume).toBeGreaterThan(0);
    });
  }

  test('a single flat beam has the volume of its box', () => {
    const base = { n: 1, m: 1, dX: 1, dY: 1 };
    const flat = { ...base, controlPoints: getDefaultControlPoints(base) };
    const axis: AxisType = { type: 'quad', globalSize: 1, relativeSize: 1 };
    const beam: BeamType = { type: 'inline', width: 0.1, height: 0.2 };
    const { volume } = inspect(buildAxisBeamBufferGeometry(axis, flat, beam));
    expect(volume).toBeCloseTo(countBeams(axis, flat, beam) * 0.1 * 0.2, 5);
  });
});

describe('pattern lines', () => {
  for (const type of PATTERNS) {
    test(`${type}: inside the grid, no empty or repeated lines`, () => {
      for (const size of SIZES) {
        for (const [n, m] of [[1, 1], [2, 2], [3, 2], [5, 1]] as const) {
          const grid = surface(n, m);
          const lines = getAxisStackGroups(axisOf(type, size), grid).flatMap((g) => g.lines);
          const keys = lines.map(([a, b]) => [a, b].map((p) => p.toArray().map((x) => (x + 0).toFixed(6).replace('-0.000000', '0.000000')).join()).sort().join('|'));
          expect(new Set(keys).size).toBe(keys.length);
          for (const [a, b] of lines) {
            expect(a.distanceTo(b)).toBeGreaterThan(1e-6);
            for (const p of [a, b]) {
              expect(Math.abs(p.x)).toBeLessThan(n * 0.75 + 1e-6);
              expect(Math.abs(p.y)).toBeLessThan(m * 0.75 + 1e-6);
            }
          }
        }
      }
    });
  }
});
