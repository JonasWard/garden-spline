import { describe, expect, setDefaultTimeout, test } from 'bun:test';

import { byLength, OVERHANG, planCutting } from './cutting';
import { fromCode, randomShell } from './genes';
import { joinAt, lengthsToBuy, LONGEST } from './joints';
import { lathGeometry } from './lath-mesh';
import { chain, visibleLaths } from './laths';
import { LATH_SPACING, type Mats, raise } from './mat';

setDefaultTimeout(60_000);

let seed = 4;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const shells: Mats[] = [];
while (shells.length < 14) {
  const mats = raise(randomShell(random, undefined, shells.length % 2 === 1));
  if (mats.works) shells.push(mats);
}

describe('cutting plan', () => {
  test('every visible piece is in exactly one lath', () => {
    for (const shell of shells) {
      const { laths, verdict } = planCutting(shell);
      // Doubled laths go where everything is double, and coinciding rings count once.
      const coincide = shell.rings.length === 2 && shell.rings[0]!.crossings[0] === shell.rings[1]!.crossings[0];
      const pieces = visibleLaths(shell).filter(({ layer }) => verdict.layers === 1 || layer < 2 || layer === 4).length - (coincide ? shell.rings[0]!.crossings.length : 0);
      expect(laths.reduce((sum, lath) => sum + lath.pieces.length, 0)).toBe(pieces);
      expect(new Set(laths.map(({ name }) => name)).size).toBe(laths.length);
    }
  });

  test('laths run straight on the flat mat and are as long as listed', () => {
    for (const shell of shells) {
      for (const { pieces, length, layer } of planCutting(shell).laths) {
        if (layer === 'R') continue;
        const [first] = pieces;
        const direction = [first!.to[0] - first!.from[0], first!.to[1] - first!.from[1]] as const;
        let total = 2 * OVERHANG;
        for (const { from, to } of pieces) {
          expect(Math.abs(to[0] - from[0] - direction[0])).toBeLessThan(1e-9);
          expect(Math.abs(to[1] - from[1] - direction[1])).toBeLessThan(1e-9);
          total += Math.hypot(to[0] - from[0], to[1] - from[1]);
        }
        expect(length).toBeCloseTo(total, 9);
      }
    }
  });

  test('the finished shell has the listed lengths within 1 cm', () => {
    for (const shell of shells) {
      const { position: P } = shell;
      const pieces = visibleLaths(shell).filter(({ layer, from }) => layer < 2 && from[0] === from[1]);
      const next = new Map(pieces.map((piece) => [`${piece.layer}:${piece.from[0]}`, piece]));
      const ends = new Set(pieces.map((piece) => `${piece.layer}:${piece.to[0]}`));
      for (const first of pieces) {
        if (ends.has(`${first.layer}:${first.from[0]}`)) continue;
        let [length, count] = [0, 0];
        for (let piece: typeof first | undefined = first; piece; piece = next.get(`${piece.layer}:${piece.to[0]}`)) {
          const [a, b] = [3 * piece.from[0], 3 * piece.to[0]];
          length += Math.hypot(P[a]! - P[b]!, P[a + 1]! - P[b + 1]!, P[a + 2]! - P[b + 2]!);
          count++;
        }
        expect(Math.abs(length - count * LATH_SPACING)).toBeLessThan(0.01);
      }
    }
  });

  test('an even mat has a bolt at every crossing where two laths meet', () => {
    const shell = shells.find(({ density }) => density.every((d) => d === 0.6))!;
    const touched = [0, 1].map((layer) => new Set(visibleLaths(shell).filter((p) => p.layer === layer).flatMap((p) => [p.from[0], p.to[0]])));
    expect(planCutting(shell).bolts).toBe([...touched[0]!].filter((k) => touched[1]!.has(k)).length);
  });

  test('towers list their rings, and groups keep every lath', () => {
    for (const shell of shells) {
      const { laths, feet } = planCutting(shell);
      expect(laths.filter(({ layer }) => layer === 'R').length).toBe(new Set(shell.rings.map(({ crossings }) => crossings[0])).size);
      expect(byLength(laths).flatMap(({ names }) => names).length).toBe(laths.length);
      expect(feet.length).toBeGreaterThan(1);
      for (const { lift } of feet) expect(lift).toBeLessThan(5);
    }
  });
});

describe('joints', () => {
  test('pieces can be bought, overlap by one stretch and add up to the lath', () => {
    for (const shell of shells) {
      const { laths, spacing, verdict } = planCutting(shell);
      for (const { layer, length, parts, joints } of laths) {
        if (layer === 'R') continue;
        expect(joints.length).toBe(verdict.layers);
        const overlaps = joints.flat().length * (spacing + 2 * OVERHANG);
        expect(parts.reduce((sum, part) => sum + part.length, 0) - overlaps).toBeCloseTo(length * verdict.layers, 6);
        for (const part of parts) expect(part.length).toBeLessThanOrEqual(LONGEST);
      }
      const names = laths.flatMap(({ parts }) => parts.map(({ name }) => name));
      expect(new Set(names).size).toBe(names.length);
    }
  });

  test('the second layer is joined in other places than the first', () => {
    // Bred until they could be built, both in two layers.
    for (const code of ['JBfPZj_sY8sbusaGA', 'G-ciA2P5Yl5TAKlf5iNUaGf34lFPit0qqC0JR']) {
      const joined = planCutting(raise(fromCode(code)!)).laths.filter(({ joints }) => joints.flat().length > 0);
      expect(joined.length).toBeGreaterThan(5);
      const same = joined.filter(({ joints: [first, second] }) => first!.some((n) => second!.includes(n)));
      expect(same.length / joined.length).toBeLessThan(0.05);
    }
  });

  test('they avoid tight bends and joints beside them, with as few as possible', () => {
    expect(joinAt(7, 7, () => 0, () => false)).toEqual([]);
    expect(joinAt(12, 7, () => 0, () => false)).toHaveLength(1);
    // One piece takes 7 stretches, so a single joint can be at 5 or 6.
    expect(joinAt(12, 7, (n) => (n === 5 ? 1 : 0), () => false)).toEqual([6]);
    expect(joinAt(12, 7, () => 0, (n) => n === 6)).toEqual([5]);
  });

  test('short pieces share a length from the shop', () => {
    expect(lengthsToBuy([3.6, 1.9, 2.0, 0.39])).toBe(2);
    // Every cut takes 3 mm, so this no longer fits.
    expect(lengthsToBuy([3.6, 0.4])).toBe(2);
    expect(lengthsToBuy([2.1, 2.1, 2.1])).toBe(3);
  });
});

test('bracing covers both diagonals of every square once', () => {
  for (const shell of shells) {
    const { position: P, size, squares } = shell;
    const diagonal = (a: number, b: number) => size * Math.hypot(...[0, 1, 2].map((c) => P[3 * a + c]! - P[3 * b + c]!));
    const all = squares.reduce((sum, [a, b, c, d]) => sum + diagonal(a, c) + diagonal(b, d), 0);
    const { cables } = planCutting(shell);
    expect(cables.reduce((sum, length) => sum + length, 0) - cables.length * 0.3).toBeCloseTo(all, 4);
  }
});

test('laths are drawn whole: every ring closes and no corner is missing', () => {
  for (const shell of shells) {
    const rings = chain(visibleLaths(shell).filter(({ layer }) => layer === 4));
    for (const { crossings } of shell.rings) {
      const ring = rings.find((whole) => whole.some(({ from }) => from[0] === crossings[0]))!;
      expect(ring.map(({ from }) => from[0]).sort()).toEqual([...crossings].sort());
      expect(ring.at(-1)!.to).toEqual(ring[0]!.from);
    }
    const { attributes, index } = lathGeometry(shell, 'curvature');
    expect(attributes.position!.array.every(Number.isFinite)).toBe(true);
    expect(attributes.normal!.array.every(Number.isFinite)).toBe(true);
    expect(Array.from(index!.array).every((k) => k < attributes.position!.count)).toBe(true);
  }
});

test('a finished shell stays as it is, however many steps are asked for', () => {
  const shell = raise(fromCode('BW5da7sT8merQvpZrHImbqUwowv6_6tEpe8hR')!);
  const finished = shell.position.slice();
  shell.step();
  expect(Buffer.from(shell.position.buffer).equals(Buffer.from(finished.buffer))).toBe(true);
});

test('a known shell keeps its list', () => {
  const { laths, bolts } = planCutting(raise(fromCode('BHzg4MW59MGLWdR05Q4Q-pae4bEa9tBrg_Rr9')!));
  expect([laths.length, bolts].every((count) => count > 20)).toBe(true);
  expect(Math.max(...laths.map(({ length }) => length)) % LATH_SPACING).toBeCloseTo(2 * OVERHANG, 6);
});
