import { type Mats, STEPS, TIGHT_BEND } from './mat';

/** One visible piece of lath: from the middle of one pair of crossings to the middle of another. */
export type Piece = {
  /** Two crossings for each end; the same one twice where the piece starts at a crossing. */
  from: readonly [number, number];
  to: readonly [number, number];
  /** 0 and 1 are the two crossing layers; 2 and 3 lie on top of them where laths are doubled. {@link RING} holds a tower. */
  layer: number;
};

export const RING = 4;

/** Density from which a lath is there: every second always, the others where it is dense enough. */
const appearsAt = (line: number): number => (line % 2 === 0 ? 0 : 0.5);
/** Density from which there is one more lath between two neighbours. */
const EXTRA = 0.78;

/**
 * The laths to draw. Bending is worked out on the full mat; this leaves laths out where the pattern opens and adds some
 * where it gathers. Laths along an edge always stay, so the outline is never broken. A table
 * model shows exactly the laths it has.
 */
export const visibleLaths = (mats: Mats): Piece[] => {
  const { laths, layer, lattice, density, squares, bend, matOf, doubleFrom, rings } = mats;
  const pieces: Piece[] = [];
  const besides = new Map<number, number>();
  const pair = (a: number, b: number) => Math.min(a, b) * 100_000 + Math.max(a, b);
  for (const square of squares) {
    square.forEach((corner, side) => {
      const key = pair(corner, square[(side + 1) % 4]!);
      besides.set(key, (besides.get(key) ?? 0) + 1);
    });
  }

  /** Doubling follows the finished shape, so it appears when the shell has come to rest. */
  const isDoubled = (a: number, b: number): boolean => {
    const from = doubleFrom[matOf[a]!]!;
    return from !== null && mats.steps >= STEPS && Math.max(bend[a]!, bend[b]!) > from * TIGHT_BEND;
  };

  layer.forEach((direction, n) => {
    const [a, b] = [laths[2 * n]!, laths[2 * n + 1]!];
    const line = Math.abs(lattice[2 * a + 1 - direction]!);
    const isEdge = (besides.get(pair(a, b)) ?? 0) < 2;
    if (!mats.thinned && !isEdge && Math.min(density[a]!, density[b]!) < appearsAt(line)) return;
    pieces.push({ from: [a, a], to: [b, b], layer: direction });
    if (!mats.thinned && isDoubled(a, b)) pieces.push({ from: [a, a], to: [b, b], layer: direction + 2 });
  });
  for (const [corner, right, opposite, front] of squares) {
    if (mats.thinned || Math.min(density[corner]!, density[right]!, density[opposite]!, density[front]!) < EXTRA) continue;
    pieces.push({ from: [corner, front], to: [right, opposite], layer: 0 }, { from: [corner, right], to: [front, opposite], layer: 1 });
  }
  for (const { crossings } of rings) {
    crossings.forEach((a, n) => {
      const b = crossings[(n + 1) % crossings.length]!;
      pieces.push({ from: [a, a], to: [b, b], layer: RING });
    });
  }
  return pieces;
};

/** Joins pieces of one layer that continue each other into whole laths. */
export const chain = (pieces: Piece[]): Piece[][] => {
  const key = (end: Piece['from']) => `${end[0]},${end[1]}`;
  const left = new Map(pieces.map((piece) => [key(piece.from), piece]));
  const ends = new Set(pieces.map((piece) => key(piece.to)));
  // A ring has no beginning, so after the laths any piece that is still left will do.
  return [...pieces.filter((piece) => !ends.has(key(piece.from))), ...pieces]
    .map((first) => {
      const whole: Piece[] = [];
      for (let next: Piece | undefined = first; next && left.delete(key(next.from)); next = left.get(key(next.to))) whole.push(next);
      return whole;
    })
    .filter((whole) => whole.length > 0);
};
