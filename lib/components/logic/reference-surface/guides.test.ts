import { describe, expect, test } from 'bun:test';
import { Vector3 } from 'three';

import { createDefaultConfiguratorState, resolveControlPoints } from '@/components/ui/state-string/densing-state';
import type { ReferenceSurface } from '../../types/reference-surface';
import { getDefaultControlPoints } from './base-compute';
import { getGuides, moveGuide } from './guides';
import { resample } from './fit-surface';

const flat = (n: number, m: number): ReferenceSurface => {
  const base = { n, m, dX: 8 / n, dY: 20 / m };
  return { ...base, controlPoints: getDefaultControlPoints(base) };
};
const { referenceSurfaceBase, controlPointDeltas } = createDefaultConfiguratorState();
const sculpted = { ...referenceSurfaceBase, controlPoints: resolveControlPoints(referenceSurfaceBase, controlPointDeltas) };

const move = (surface: ReferenceSurface, index: number, by: Vector3, mirror = false): ReferenceSurface => ({
  ...surface,
  controlPoints: moveGuide(surface, index, getGuides(surface)[index]!.clone().add(by), mirror)
});

describe('guides', () => {
  test('a guide goes where it is put and the others stay', () => {
    const by = new Vector3(0.6, -0.3, 1.5);
    for (const surface of [flat(2, 4), flat(5, 5), flat(12, 9), flat(7, 11), sculpted]) {
      const before = getGuides(surface);
      before.forEach((_, index) => {
        getGuides(move(surface, index, by)).forEach((guide, k) => {
          const expected = k === index ? before[k]!.clone().add(by) : before[k]!;
          expect(guide.distanceTo(expected)).toBeLessThan(k === index ? 0.01 : 0.03 * by.length());
        });
      });
    }
  });

  test('lifting a guide barely lowers the surface beside it, on any number of divisions', () => {
    for (let m = 2; m <= 12; m++) {
      const surface = flat(6, m);
      getGuides(surface).forEach((_, index) => {
        if (index % 3 !== 1) return;
        const heights = resample(move(surface, index, new Vector3(0, 0, 3)), { n: 24, m: 48 }).map((p) => p.z);
        expect(Math.min(...heights)).toBeGreaterThan(-0.15);
        expect(Math.max(...heights)).toBeLessThan(3.03);
      });
    }
  });

  test('the shape hardly depends on the number of divisions, for the same guides', () => {
    const [coarse, fine] = [8, 12].map((m) => resample(move(flat(6, m), 7, new Vector3(0, 0, 3)), { n: 20, m: 40 }));
    const differences = coarse!.map((p, k) => p.distanceTo(fine![k]!));
    expect(Math.max(...differences)).toBeLessThan(0.15);
  });

  test('mirroring moves the opposite edge the other way and keeps the crown centred', () => {
    const edge = getGuides(move(flat(6, 8), 3, new Vector3(1, 0.5, 2), true));
    const start = getGuides(flat(6, 8));
    expect(edge[3]!.clone().sub(start[3]!).distanceTo(new Vector3(1, 0.5, 2))).toBeLessThan(0.01);
    expect(edge[5]!.clone().sub(start[5]!).distanceTo(new Vector3(-1, 0.5, 2))).toBeLessThan(0.01);
    const crown = getGuides(move(flat(6, 8), 7, new Vector3(1, 0, 2), true))[7]!;
    expect(crown.distanceTo(new Vector3(0, 0, 2))).toBeLessThan(0.01);
  });

  test('small grids have fewer guides and still work', () => {
    for (const [n, m, count] of [[1, 1, 4], [1, 4, 6], [3, 2, 6], [5, 5, 9], [5, 8, 15]] as const) {
      const surface = flat(n, m);
      expect(getGuides(surface).length).toBe(count);
      expect(getGuides(move(surface, 1, new Vector3(0, 0, 1)))[1]!.z).toBeCloseTo(1, 2);
    }
  });

  test('three domes with two narrow waists take seven drags from flat', () => {
    let surface = flat(8, 12);
    for (const [index, by] of [
      [1, [0, 0, 3]], [4, [0, 0, 2]], [7, [0, 0, 3.5]], [10, [0, 0, 2]], [13, [0, 0, 3]],
      [3, [1.2, 0, 0]], [9, [1.2, 0, 0]]
    ] as const) surface = move(surface, index, new Vector3(...by), true);

    const spine = resample(surface, { n: 2, m: 40 }).filter((_, k) => k % 3 === 1).map((p) => p.z);
    const domes = spine.filter((z, i) => (i === 0 || z > spine[i - 1]!) && (i === spine.length - 1 || z > spine[i + 1]!));
    expect(domes.length).toBe(3);
    const guides = getGuides(surface);
    const widths = [0, 3, 6, 9, 12].map((k) => guides[k + 2]!.x - guides[k]!.x);
    expect(widths.map((w) => Math.round(w * 10) / 10)).toEqual([8, 5.6, 8, 5.6, 8]);
  });
});
