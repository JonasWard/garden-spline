import { describe, expect, setDefaultTimeout, test } from 'bun:test';

import { stretch } from './build';
import { OVERHANG, planCutting } from './cutting';
import { cross, fromCode, MAT_LENGTH, mutate, type Random, randomShell, type Shell, toCode } from './genes';
import { visibleLaths } from './laths';
import { groundHeight, LATH_SPACING, Mats, raise, TIGHT_BEND } from './mat';

/** Raising many shells takes a while on a slow machine. */
setDefaultTimeout(60_000);

/** Repeatable random numbers. */
const seeded = (seed: number): Random => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

const working = (count: number, seed: number): Shell[] => {
  const random = seeded(seed);
  const shells: Shell[] = [];
  for (let tries = 0; shells.length < count && tries < count * 8; tries++) {
    const shell = randomShell(random);
    if (raise(shell).works) shells.push(shell);
  }
  return shells;
};

describe('genes', () => {
  const random = seeded(1);
  const shells = Array.from({ length: 200 }, () => randomShell(random));

  test('a shell survives being written into a link', () => {
    for (const shell of shells) {
      expect(fromCode(toCode(shell))).toEqual(shell);
      expect(toCode(shell).length).toBeLessThan(115);
    }
  });

  test('damaged links are refused', () => {
    const code = toCode(shells[0]!);
    for (const bad of [null, '', 'A', code.slice(1), `${code}A`, `z${code.slice(1)}`, `${code.slice(0, -1)}!`]) expect(fromCode(bad)).toBeNull();
  });

  test('relatives are valid, and wilder ones differ more', () => {
    const difference = (wild: number) =>
      shells.reduce((sum, shell) => {
        const relative = mutate(shell, wild, random);
        expect(fromCode(toCode(relative))).toEqual(relative);
        return sum + shell.mats[0]!.reduce((d, gene, i) => d + Math.abs(gene - relative.mats[0]![i]!), 0);
      }, 0);
    expect(difference(0.3)).toBeLessThan(difference(0.8));
    expect(difference(0.8)).toBeLessThan(difference(1.5));
  });

  test('a child takes every gene from one of its parents, and some from both', () => {
    const [a, b] = [0, 63].map((value) => ({ garden: 0, tower: false, large: false, mats: [new Array<number>(MAT_LENGTH).fill(value)] })) as [Shell, Shell];
    let mixed = 0;
    for (let n = 0; n < 50; n++) {
      const child = cross(a, b, random).mats[0]!;
      expect(child.every((gene) => gene === 0 || gene === 63)).toBe(true);
      if (new Set(child).size === 2) mixed++;
    }
    expect(mixed).toBeGreaterThan(40);
  });
});

describe('mats', () => {
  const shells = working(6, 7);

  test('enough random shells can be bent', () => expect(shells.length).toBe(6));

  test('the same link raises exactly the same shell', () => {
    const bytes = (shell: Shell) => Buffer.from(raise(shell).position.buffer);
    for (const shell of shells.slice(0, 3)) expect(bytes(fromCode(toCode(shell))!).equals(bytes(shell))).toBe(true);
  });

  test('mats in a group lie on each other without passing through', () => {
    const random = seeded(3);
    const groups: Shell[] = [];
    while (groups.length < 12) {
      const shell = randomShell(random);
      if (shell.mats.length > 1) groups.push(shell);
    }
    const raised = groups.map(raise);
    const apart = raised.filter((mats) => mats.crossings === 0);
    // About three in four over many groups; the others are never offered.
    expect(apart.length / groups.length).toBeGreaterThan(0.5);
    for (const mats of raised) {
      if (!mats.works) continue;
      expect(mats.crossings).toBe(0);
      const standing = new Set(mats.feet.map((k) => mats.matOf[k]));
      expect(standing.size).toBe(new Set(mats.matOf).size);
    }
  });

  test('laths keep their length and nothing sinks into the ground', () => {
    for (const shell of shells) {
      const mats = raise(shell);
      const { position: P, laths } = mats;
      expect(mats.lengthError).toBeLessThan(0.04);
      for (let k = 0; k < P.length; k += 3) expect(P[k + 2]! - groundHeight(shell.garden, P[k]!, P[k + 1]!)).toBeGreaterThan(-0.05);
      const total = laths.length / 2;
      expect(total * LATH_SPACING).toBeGreaterThan(40);
    }
  });
});

describe('lath pattern', () => {
  const random = seeded(12);
  const many = Array.from({ length: 60 }, () => new Mats(randomShell(random)));

  test('an even pattern shows every lath once', () => {
    const even = many.filter(({ density }) => density.every((d) => d === 0.6));
    expect(even.length).toBeGreaterThan(5);
    for (const mats of even) expect(visibleLaths(mats).length).toBe(mats.laths.length / 2);
  });

  test('patterns range from open to dense', () => {
    const shares = many.map((mats) => visibleLaths(mats).length / (mats.laths.length / 2));
    expect(Math.min(...shares)).toBeLessThan(0.75);
    expect(Math.max(...shares)).toBeGreaterThan(1.6);
  });

  test('every lath belongs to one connected mat', () => {
    for (const mats of many) {
      const root = mats.matOf.map((_, k) => k);
      const find = (k: number): number => (root[k] === k ? k : (root[k] = find(root[k]!)));
      const used = new Set<number>();
      for (const { from, to } of visibleLaths(mats)) {
        for (const k of [...from, ...to]) {
          used.add(k);
          root[find(k)] = find(from[0]);
        }
      }
      expect(new Set([...used].map(find)).size).toBeLessThanOrEqual(new Set([...used].map((k) => mats.matOf[k])).size);
    }
  });

  test('laths are doubled only where the finished shell bends most', () => {
    const shells = working(8, 21).map(raise);
    let doubled = 0;
    for (const mats of shells) {
      for (const { from, to, layer } of visibleLaths(mats)) {
        if (layer < 2) continue;
        doubled++;
        const doubleFrom = mats.doubleFrom[mats.matOf[from[0]]!];
        expect(Math.max(mats.bend[from[0]]!, mats.bend[to[0]]!)).toBeGreaterThan(doubleFrom! * TIGHT_BEND);
      }
    }
    expect(doubled).toBeGreaterThan(20);
  });
});

describe('towers', () => {
  const random = seeded(5);
  const shells = Array.from({ length: 24 }, () => randomShell(random, undefined, true));
  const raised = shells.map(raise);

  test('most of them work, and many are really tall', () => {
    // About four in five; the others stretch a lath or squeeze a ring oval.
    expect(raised.filter((tower) => tower.works).length).toBeGreaterThan(14);
    expect(raised.filter((tower) => tower.height > 6).length).toBeGreaterThan(8);
  });

  test('they are shared, changed and crossed like mats', () => {
    for (const [n, shell] of shells.entries()) {
      expect(fromCode(toCode(shell))).toEqual(shell);
      const child = cross(shell, shells[(n + 1) % shells.length]!, random);
      for (const relative of [mutate(shell, 1, random), child]) {
        expect(relative.tower).toBe(true);
        expect(fromCode(toCode(relative))).toEqual(relative);
      }
    }
  });

  test('rings are closed and nearly round', () => {
    for (const { works, rings, roundness } of raised) {
      expect(rings.length).toBe(2);
      for (const { crossings } of rings) expect(crossings.length).toBeGreaterThanOrEqual(16);
      if (works) expect(roundness).toBeGreaterThan(0.75);
    }
  });
});

test('a large shell is the same design at 1.5 times the size, with gentler bends', () => {
  const shell = fromCode('DAWJQWGtQ-8RH08ej')!;
  const large = { ...shell, garden: 0, large: true };
  expect(fromCode(toCode(large))).toEqual(large);
  const [small, big] = [raise({ ...shell, garden: 0 }), raise(large)];
  expect(big.height / small.height).toBeCloseTo(1.5, 6);
  const longest = (mats: typeof big) => Math.max(...planCutting(mats).laths.map(({ length }) => length - 2 * OVERHANG));
  expect(longest(big) / longest(small)).toBeCloseTo(1.5, 6);
  const [gentle, tight] = [big, small].map((mats) => Math.max(...stretch(mats, [20, 40]))) as [number, number];
  expect(tight / gentle).toBeCloseTo(1.5, 4);
  const random = seeded(1);
  expect([mutate(large, 1, random).large, cross(large, shell, random).large]).toEqual([true, true]);
});

test('links with a first letter that means nothing do not open', () => {
  for (const letter of ['M', 'z', '_']) expect(fromCode(`${letter}AWJQWGtQ-8RH08ej`)).toBeNull();
});

test('shells kept before there were towers still open', () => {
  const kept = fromCode('BHzg4MW59MGLWdR05Q4Q-pae4bEa9tBrg_Rr9')!;
  expect([kept.garden, kept.tower, kept.mats.length]).toEqual([1, false, 1]);
  expect(raise(kept).works).toBe(true);
});
