import { describe, expect, setDefaultTimeout, test } from 'bun:test';

import { byLength, OVERHANG, planCutting } from './cutting';
import { fromCode, randomShell } from './genes';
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
      const { laths } = planCutting(shell);
      const pieces = visibleLaths(shell).length;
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
      expect(laths.filter(({ layer }) => layer === 'R').length).toBe(shell.rings.length);
      expect(byLength(laths).flatMap(({ names }) => names).length).toBe(laths.length);
      expect(feet.length).toBeGreaterThan(1);
      for (const { lift } of feet) expect(lift).toBeLessThan(5);
    }
  });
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
