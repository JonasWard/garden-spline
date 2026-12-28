import { type Piece, RING, visibleLaths } from './laths';
import { groundHeight, LATH_SPACING, type Mats } from './mat';

/** Wood beyond the first and last crossing, so that the bolt there does not split the end (m). */
export const OVERHANG = 0.05;

type Point = readonly [number, number];

export type Lath = {
  /** Layer and number, such as `B7`; with the mat in front when there are several, such as `2-B7`. */
  name: string;
  mat: number;
  /** Below, above, doubled on top, or ring. */
  layer: 'B' | 'A' | 'D' | 'R';
  /** Length to saw (m). */
  length: number;
  /** Its pieces on the flat mat; for a ring, where it is tied on. */
  pieces: { from: Point; to: Point }[];
};

export type Foot = {
  name: string;
  mat: number;
  /** On the flat mat. */
  place: Point;
  /** Where it goes: east and north of the middle of the garden, and its height above the ground there (m). */
  east: number;
  north: number;
  lift: number;
};

export type CuttingPlan = { laths: Lath[]; feet: Foot[]; bolts: number; seam: number | null; mats: number };

const LAYER_NAMES = ['B', 'A', 'D', 'D', 'R'] as const;

/** Joins pieces that continue each other into whole laths. */
const chain = (pieces: Piece[]): Piece[][] => {
  const key = (end: Piece['from']) => `${end[0]},${end[1]}`;
  const byStart = new Map(pieces.map((piece) => [key(piece.from), piece]));
  const ends = new Set(pieces.map((piece) => key(piece.to)));
  return pieces
    .filter((piece) => !ends.has(key(piece.from)))
    .map((first) => {
      const whole = [first];
      for (let next = byStart.get(key(first.to)); next; next = byStart.get(key(next.to))) whole.push(next);
      return whole;
    });
};

/** Everything needed to saw, lay out and raise a finished shell. */
export const planCutting = (shell: Mats): CuttingPlan => {
  const { flat, matOf, position: P, seam, rings, garden } = shell;
  const pieces = visibleLaths(shell);
  const middle = ([a, b]: Piece['from']): Point => {
    // The two crossings of one end can lie on either side of the seam.
    const across = seam !== null && Math.abs(flat[2 * a]! - flat[2 * b]!) > seam / 2 ? seam : 0;
    return [(Math.min(flat[2 * a]!, flat[2 * b]!) + across + Math.max(flat[2 * a]!, flat[2 * b]!)) / 2, (flat[2 * a + 1]! + flat[2 * b + 1]!) / 2];
  };
  const onFlat = (piece: Piece) => {
    const [from, to] = [middle(piece.from), middle(piece.to)];
    if (seam === null || Math.abs(from[0] - to[0]) < seam / 2) return { from, to };
    return from[0] < to[0] ? { from: [from[0] + seam, from[1]] as const, to } : { from, to: [to[0] + seam, to[1]] as const };
  };

  const mats = new Set(matOf).size;
  const counts = new Map<string, number>();
  const number = (mat: number, layer: string): string => {
    const key = mats > 1 ? `${mat + 1}-${layer}` : layer;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return `${key}${counts.get(key)}`;
  };
  const laths = [0, 1, 2, 3].flatMap((layer) =>
    chain(pieces.filter((piece) => piece.layer === layer)).map((whole): Lath => {
      const mat = matOf[whole[0]!.from[0]]!;
      return {
        name: number(mat, LAYER_NAMES[layer]!),
        mat,
        layer: LAYER_NAMES[layer]!,
        length: whole.length * LATH_SPACING + 2 * OVERHANG,
        pieces: whole.map(onFlat)
      };
    })
  );
  for (const { crossings } of rings) {
    const length = crossings.reduce((sum, a, n) => {
      const b = crossings[(n + 1) % crossings.length]!;
      return sum + Math.hypot(P[3 * a]! - P[3 * b]!, P[3 * a + 1]! - P[3 * b + 1]!, P[3 * a + 2]! - P[3 * b + 2]!);
    }, 0);
    const tied = crossings.map((a, n): Piece => {
      const b = crossings[(n + 1) % crossings.length]!;
      return { from: [a, a], to: [b, b], layer: RING };
    });
    laths.push({ name: number(0, LAYER_NAMES[RING]!), mat: 0, layer: 'R', length, pieces: tied.map(onFlat) });
  }

  /** Laths can meet at the ends and in the middle of a piece, where one more runs between two others. */
  const meetings = (layer: number) =>
    new Set(
      pieces
        .filter((piece) => piece.layer === layer)
        .flatMap((piece) => {
          const { from, to } = onFlat(piece);
          const wrap = (x: number) => (seam === null ? x : (x + seam) % seam);
          return [0, 0.5, 1].map((t) => {
            const x = wrap(from[0] + (to[0] - from[0]) * t);
            return `${matOf[piece.from[0]]}:${Math.round(x * 1000) % Math.round((seam ?? 1e6) * 1000)}:${Math.round((from[1] + (to[1] - from[1]) * t) * 1000)}`;
          });
        })
    );
  const over = meetings(1);
  const bolts = [...meetings(0)].filter((place) => over.has(place)).length;

  const feet = shell.feet.map((k, n): Foot => {
    const [east, north, height] = [P[3 * k]!, P[3 * k + 1]!, P[3 * k + 2]!];
    return {
      name: `F${n + 1}`,
      mat: matOf[k]!,
      place: [flat[2 * k]!, flat[2 * k + 1]!],
      east,
      north,
      lift: Math.max(0, height - groundHeight(garden, east, north))
    };
  });
  return { laths, feet, bolts, seam, mats };
};

/** Laths of equal length together, longest first. */
export const byLength = (laths: Lath[]): { length: number; names: string[] }[] => {
  const groups = new Map<number, string[]>();
  for (const { length, name } of laths) {
    const centimetres = Math.round(length * 100);
    groups.set(centimetres, [...(groups.get(centimetres) ?? []), name]);
  }
  return [...groups].sort((a, b) => b[0] - a[0]).map(([centimetres, names]) => ({ length: centimetres / 100, names }));
};
