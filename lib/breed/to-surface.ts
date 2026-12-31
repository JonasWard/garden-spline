import { Vector3 } from 'three';

import { fitControlPoints } from '@/lib/components/logic/reference-surface/fit-surface';
import type { AxisType } from '@/lib/components/types/axis';
import type { ReferenceSurface } from '@/lib/components/types/reference-surface';
import { outlineRadius, readShell, readTower, type Shell, towerEdges } from './genes';
import { LATH_SPACING, type Mats } from './mat';

/** The most divisions a configurator link can store. */
const DIVISIONS = 12;
/** Crossings that decide where one place on the surface lies. */
const NEAREST = 10;
/** Metres per repeat of the square pattern, which has two laths each way; about as open as most mats. */
const REPEAT = 1.5;

type Place = [number, number];

/** Flat place on the first mat for a place on a square from -1 to 1, so that the square's edge is the mat's outline. */
const placeOnMat = (shell: Shell) => {
  const plan = readShell(shell)[0]!;
  const [cos, sin] = [Math.cos(plan.grain), Math.sin(plan.grain)];
  const narrowest = plan.size * (1 - plan.lobes);
  return (s: number, t: number): Place => {
    const [a, b] = [s * Math.sqrt(1 - (t * t) / 2), t * Math.sqrt(1 - (s * s) / 2)];
    const share = Math.hypot(a, b);
    const angle = Math.atan2((a * sin + b * cos) * plan.length, (a * cos - b * sin) / plan.length);
    // Round in the middle, with the lobes growing outwards, so that lines never fold over.
    const radius = share * (narrowest + (outlineRadius(plan, angle) - narrowest) * share * share);
    const [x, y] = [radius * Math.cos(angle) * plan.length, (radius * Math.sin(angle)) / plan.length];
    return [x * cos + y * sin, y * cos - x * sin];
  };
};

/** The same for a tower: once around from left to right, and from its feet to its petals. */
const placeOnTower = (shell: Shell, seam: number) => {
  const plan = readTower(shell.mats[0]!);
  const height = (plan.tall * seam) / plan.around / 2;
  return (s: number, t: number): Place => {
    const [bottom, top] = towerEdges(plan, s * Math.PI);
    return [(s * seam) / 2, (bottom + ((t + 1) / 2) * (top - bottom)) * height];
  };
};

/** Where a flat place ends up on the raised mat: a plane through the crossings around it, the closest counting most. */
const createLift = ({ flat, matOf, position, seam, size }: Mats) => {
  const crossings = matOf.flatMap((mat, k) => (mat === 0 ? [k] : []));
  return ([x, y]: Place): Vector3 => {
    const near = crossings
      .map((k) => {
        const across = flat[2 * k]! - x;
        const dx = seam ? across - seam * Math.round(across / seam) : across;
        const dy = flat[2 * k + 1]! - y;
        return { k, dx, dy, square: dx * dx + dy * dy };
      })
      .sort((a, b) => a.square - b.square)
      .slice(0, NEAREST)
      .map((c) => ({ ...c, weight: 1 / (c.square + 0.02) ** 2 }));
    const total = near.reduce((sum, c) => sum + c.weight, 0);
    const mean = (value: (c: (typeof near)[number]) => number) => near.reduce((sum, c) => sum + c.weight * value(c), 0) / total;
    const [mx, my] = [mean((c) => c.dx), mean((c) => c.dy)];
    // The small extra keeps this solvable where all crossings lie in one line.
    const xx = mean((c) => (c.dx - mx) ** 2) + 1e-4;
    const yy = mean((c) => (c.dy - my) ** 2) + 1e-4;
    const xy = mean((c) => (c.dx - mx) * (c.dy - my));
    const [p, q, r] = [0, 1, 2].map((axis) => {
      const at = (k: number) => position[3 * k + axis]!;
      const [xp, yp] = [mean((c) => (c.dx - mx) * at(c.k)), mean((c) => (c.dy - my) * at(c.k))];
      const share = xx * yy - xy * xy;
      return (mean((c) => at(c.k)) - (mx * (xp * yy - yp * xy) + my * (yp * xx - xp * xy)) / share) * size;
    });
    return new Vector3(p, q, r);
  };
};

const metres = (value: number) => Number(value.toFixed(2));

/**
 * A configurator surface and pattern close to a finished shell. Only the first mat fits on one surface; openings are
 * closed, and laths follow the outline instead of running straight.
 */
export const toSurface = (shell: Shell, mats: Mats): { surface: ReferenceSurface; axis: AxisType } => {
  const { seam, size, flat, matOf } = mats;
  const place = seam ? placeOnTower(shell, seam) : placeOnMat(shell);
  const lift = createLift(mats);
  const targets = Array.from({ length: (DIVISIONS + 1) ** 2 }, (_, k) =>
    lift(place(((k % (DIVISIONS + 1)) / DIVISIONS) * 2 - 1, (Math.floor(k / (DIVISIONS + 1)) / DIVISIONS) * 2 - 1))
  );
  const count = targets.length;
  const [x, y] = [targets.reduce((sum, p) => sum + p.x, 0) / count, targets.reduce((sum, p) => sum + p.y, 0) / count];
  const lowest = Math.min(...targets.map((p) => p.z));
  for (const p of targets) p.sub(new Vector3(x, y, lowest));

  const extent = (side: 0 | 1) => {
    const values = matOf.flatMap((mat, k) => (mat === 0 ? [flat[2 * k + side]!] : []));
    return Math.max(...values) - Math.min(...values) + LATH_SPACING;
  };
  const [width, depth] = [(seam ?? extent(0)) * size, extent(1) * size];
  const base = { n: DIVISIONS, m: DIVISIONS, dX: metres(width / DIVISIONS), dY: metres(depth / DIVISIONS) };
  return {
    surface: { ...base, controlPoints: fitControlPoints(base, targets) },
    // A tower has diagonal laths, which only patterns with three directions have.
    axis: seam
      ? { type: 'tri', globalSize: 1, fit: { across: mats.around, along: null } }
      : { type: 'quad', globalSize: 1, relativeSize: 1, fit: { across: Math.max(1, Math.round(width / REPEAT)), along: null } }
  };
};
