import { describe, expect, test } from 'bun:test';

import { FULL_BEND, surfaceBending } from './curvature';
import { MAT_LENGTH } from './genes';
import { Mats } from './mat';

const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** Median degree and type of a flat mat laid over a surface; `skew` pushes the crossings out of square. */
const over = (height: (x: number, y: number) => number, skew = 0) => {
  const mats = new Mats({ garden: 0, tower: false, large: false, mats: [new Array<number>(MAT_LENGTH).fill(20)] });
  const [sin, cos] = [Math.sin(skew), Math.cos(skew)];
  for (let k = 0; k < mats.matOf.length; k++) {
    const [i, j] = [mats.lattice[2 * k]! / 2, mats.lattice[2 * k + 1]! / 2];
    const [x, y] = [i + j * sin, j * cos];
    mats.position.set([x, y, height(x, y)], 3 * k);
  }
  mats.measure();
  const all = surfaceBending(mats);
  const near = mats.matOf.flatMap((_, k) => (Math.hypot(mats.position[3 * k]!, mats.position[3 * k + 1]!) < 1.6 ? [k] : []));
  return { degree: middle(near.map((k) => all[2 * k]!)) * FULL_BEND, type: middle(near.map((k) => all[2 * k + 1]!)) };
};

describe('surface bending', () => {
  for (const skew of [0, 0.5, -0.6]) {
    test(`tells flat, single and double curvature apart, laths ${skew} out of square`, () => {
      expect(over(() => 1, skew).degree).toBeCloseTo(0, 6);
      const barrel = over((x, y) => -0.05 * (x + y) ** 2, skew);
      expect(barrel.type).toBeCloseTo(0, 1);
      expect(barrel.degree).toBeCloseTo(0.2, 1);
      const dome = over((x, y) => -0.1 * (x * x + y * y), skew);
      expect(dome.type).toBeGreaterThan(0.75);
      expect(dome.degree).toBeCloseTo(0.2, 1);
      expect(over((x, y) => 0.1 * (x * x - y * y), skew).type).toBeLessThan(-0.75);
      expect(over((x, y) => 0.2 * x * y, skew).type).toBeLessThan(-0.75);
    });
  }

  test('a tower that has not been shaped yet is single curved', () => {
    const tower = new Mats({ garden: 0, tower: true, large: false, mats: [new Array<number>(16).fill(0)] });
    tower.measure();
    const all = surfaceBending(tower);
    const crossings = tower.matOf.map((_, k) => k);
    expect(middle(crossings.map((k) => Math.abs(all[2 * k + 1]!)))).toBeLessThan(0.05);
    const radius = Math.hypot(tower.position[0]!, tower.position[1]!);
    expect(Math.abs(middle(crossings.map((k) => all[2 * k]!)) * FULL_BEND * radius - 1)).toBeLessThan(0.05);
  });
});
