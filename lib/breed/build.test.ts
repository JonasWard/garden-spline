import { describe, expect, setDefaultTimeout, test } from 'bun:test';

import { explain, judge, LATHS, lathFor, missing, stretch, tightShare } from './build';
import { fromCode, MAT_LENGTH, randomShell } from './genes';
import { Mats, raise } from './mat';
import { pulling, sag, solve, type Spring } from './weight';

setDefaultTimeout(60_000);

const gravity = 9.81;

describe('bends', () => {
  /** A mat bent over a barrel, its laths along and across the axis. */
  const barrel = (radius: number) => {
    const mats = new Mats({ garden: 0, tower: false, large: false, mats: [new Array<number>(MAT_LENGTH).fill(20)] });
    for (let k = 0; k < mats.matOf.length; k++) {
      const angle = (mats.lattice[2 * k]! * 0.5) / radius;
      mats.position.set([Math.sin(angle) * radius, mats.lattice[2 * k + 1]! * 0.5, Math.cos(angle) * radius], 3 * k);
    }
    mats.measure();
    return mats;
  };

  test('stretch over a barrel is half the thickness over the radius', () => {
    const all = [...stretch(barrel(3), [20, 40])].filter((value) => value > 0.01).sort();
    expect(all[Math.floor(all.length / 2)]!).toBeCloseTo((0.01 / 3) * 100, 2);
  });

  test('the thickest lath that bends far enough is chosen', () => {
    expect(lathFor(barrel(3.3))).toEqual([30, 50]);
    expect(lathFor(barrel(2.2))).toEqual([20, 40]);
    expect(lathFor(barrel(1.3))).toEqual([12, 30]);
    expect(lathFor(barrel(1))).toBeNull();
    expect(tightShare(barrel(1), LATHS.at(-1)!)).toBeGreaterThan(0.3);
  });
});

describe('own weight', () => {
  test('a beam fixed at one end bends as in the textbook', () => {
    const [count, step, stiffness, load] = [21, 0.2, 1100, 5];
    const position = Float64Array.from({ length: 3 * count }, (_, n) => (n % 3 === 0 ? (n / 3) * step : 0));
    const springs: Spring[] = [];
    for (let k = 0; k < count - 1; k++) springs.push({ crossings: [k, k + 1], along: 1e7 });
    for (let k = 1; k < count - 1; k++) springs.push({ crossings: [k - 1, k, k + 1], bending: stiffness / step ** 3 });
    // The last crossing carries half a piece.
    const weight = new Float64Array(count).fill(load * step).fill((load * step) / 2, count - 1);
    const moved = solve(position, springs, weight, new Set([0, 1]));
    const length = (count - 1.5) * step;
    expect(Math.abs(moved[3 * (count - 1) + 2]! / ((-load * length ** 4) / (8 * stiffness)) - 1)).toBeLessThan(0.05);
  });

  test('a hanging rope of laths stretches by its weight', () => {
    const position = Float64Array.from([0, 0, 2, 0, 0, 1, 0, 0, 0]);
    const springs: Spring[] = [{ crossings: [0, 1], along: 1000 }, { crossings: [1, 2], along: 1000 }];
    const moved = solve(position, springs, Float64Array.from([0, gravity, gravity]), new Set([0]));
    expect(moved[5]!).toBeCloseTo((-2 * gravity) / 1000, 4);
    expect(moved[8]!).toBeCloseTo((-3 * gravity) / 1000, 4);
  });

  test('cables only pull', () => {
    // A post on a table, with a cable to the left and one to the right, pushed over to the right.
    const position = Float64Array.from([0, 0, 1, -1, 0, 0, 1, 0, 0]);
    const cables: [number, number][] = [[1, 0], [2, 0]];
    expect(pulling(position, cables, Float64Array.from([0.01, 0, 0, 0, 0, 0, 0, 0, 0]))).toEqual([cables[0]!]);
  });

  test('two layers and bracing make a shell stiffer', () => {
    let seed = 8;
    const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    for (const tower of [false, true]) {
      let shell = raise(randomShell(random, 0, tower));
      while (!shell.works) shell = raise(randomShell(random, 0, tower));
      expect(sag(shell, [15, 40], 2)).toBeLessThan(sag(shell, [15, 40]));
      expect(sag(shell, [15, 40])).toBeLessThan(sag(shell, [15, 40], 1, false));
    }
  });
});

describe('verdict', () => {
  // Bred until they could be built, and the shell the page opens with.
  test.each(['Fb0_Uob1dbFNHox0Y', 'DYp7_eNQymOD3KRdd', 'BW5da7sT8merQvpZrHImbqUwowv6_6tEpe8hR'])('%s has reasons that fit', (code) => {
    const { lath, layers, tight, sag: moved, works } = judge(raise(fromCode(code)!));
    expect(LATHS).toContain(lath as (typeof LATHS)[number]);
    expect(works).toBe(tight <= 0.01 && moved! <= 0.02);
    expect([1, 2]).toContain(layers);
  });

  test('what is missing is nothing for a buildable shell and grows with every excess', () => {
    const verdict = { lath: [15, 40], layers: 1, tight: 0, sag: 0.02, works: true } as const;
    expect(missing(verdict)).toBe(0);
    expect(missing({ ...verdict, tight: 0.04 })).toBeCloseTo(2, 9);
    expect(missing({ ...verdict, tight: 0.04, sag: 0.04 })).toBeCloseTo(3, 9);
  });

  test('the weight is skipped only when the bends alone miss the goal', () => {
    const wild = raise(fromCode('EJqTOb3_4nYHO8S9F')!);
    const all = judge(wild);
    expect(judge(wild, missing(all))).toEqual(all);
    expect(judge(wild, 1)).toMatchObject({ tight: all.tight, sag: null, works: false });
  });

  test('it says what stands in the way', () => {
    const verdict = { lath: [15, 40], layers: 2, tight: 0.004, sag: 0.01, works: true } as const;
    expect(explain(verdict, 4)).toStartWith('Can be built from 15 × 40 mm laths in two layers');
    expect(explain({ ...verdict, tight: 0.12, works: false }, 4)).toContain('12% of the bends');
    expect(explain({ ...verdict, sag: 0.05, works: false }, 4)).toContain('sags 20 cm');
    expect(explain({ ...verdict, sag: 900, works: false }, 4)).toContain('can’t carry its own weight');
  });

  test('a shell bred for it can be built, a wild one cannot', () => {
    expect(judge(raise(fromCode('Fk6r_fLvzh_ZI_jTc')!)).works).toBe(true);
    expect(judge(raise(fromCode('EJqTOb3_4nYHO8S9F')!)).works).toBe(false);
  });
});
