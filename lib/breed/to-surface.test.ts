import { describe, expect, test } from 'bun:test';
import { Box3, Vector3 } from 'three';

import {
  absoluteToControlPointDeltas,
  CONTROL_POINT_DELTA_MAX,
  resolveControlPoints
} from '@/lib/components/logic/reference-surface/control-point-deltas';
import { resample } from '@/lib/components/logic/reference-surface/fit-surface';
import { fromCode, mutate, type Shell } from './genes';
import { raise } from './mat';
import { toSurface } from './to-surface';

/** The shell a first visit starts with, and a plain tower. */
const basket = fromCode('BW5da7sT8merQvpZrHImbqUwowv6_6tEpe8hR')!;
const tower: Shell = { garden: 0, tower: true, large: false, mats: [[30, 30, 45, 30, 30, 30, 32, 32, 20, 40, 20, 40, 0, 0, 30, 0]] };
/** Always the same relatives. */
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe('a bred shell in the configurator', () => {
  const shells = [basket, tower, { ...basket, large: true }, { ...tower, large: true }, mutate(basket, 0.5, random(7)), mutate(tower, 0.5, random(7))];

  test.each(shells.map((shell, n) => [n, shell] as const))('shell %i keeps its form, also after going into a link', (_, shell) => {
    const mats = raise(shell);
    const { surface } = toSurface(shell, mats);
    const deltas = absoluteToControlPointDeltas(surface, surface.controlPoints);
    for (const delta of deltas) {
      for (const move of Object.values(delta ?? {})) expect(Math.abs(move)).toBeLessThan(CONTROL_POINT_DELTA_MAX);
    }
    const drawn = resample({ ...surface, controlPoints: resolveControlPoints(surface, deltas) }, { n: 70, m: 70 });
    const crossings = mats.matOf.map((_, k) => new Vector3(...mats.position.subarray(3 * k, 3 * k + 3)).multiplyScalar(mats.size));

    const [have, want] = [new Box3().setFromPoints(drawn), new Box3().setFromPoints(crossings)];
    const difference = have.getSize(new Vector3()).sub(want.getSize(new Vector3()));
    for (const side of difference.toArray()) expect(Math.abs(side)).toBeLessThan(0.9);

    const move = have.getCenter(new Vector3()).sub(want.getCenter(new Vector3()));
    const gaps = crossings.map((p) => Math.sqrt(Math.min(...drawn.map((q) => q.distanceToSquared(p.clone().add(move))))));
    expect(gaps.sort((a, b) => a - b)[Math.floor(gaps.length * 0.9)]).toBeLessThan(0.4);
  });

  test('a tower closes', () => {
    const { controlPoints, n } = toSurface(tower, raise(tower)).surface;
    for (let k = 0; k < controlPoints.length; k += n + 1) expect(controlPoints[k]!.distanceTo(controlPoints[k + n]!)).toBeLessThan(0.01);
  });
});
