import type { LathSize } from './build';
import { visibleLaths } from './laths';
import { LATH_SPACING, type Mats } from './mat';

/** Softwood: stiffness (N/m²) and weight (N/m³). */
const [STIFFNESS, WEIGHT] = [10e9, 5000];
/** Stiffness of a 3 mm steel cable (N), the diagonal bracing. */
const CABLE = 4.5e5;
/** Share that a loose cable keeps, so that the equations always have an answer. */
const LOOSE = 0.01;
/** Most rounds of finding out which cables pull; usually two or three are enough. */
const CABLE_ROUNDS = 5;
/**
 * How much stiffer against bending two layers are than one, with blocks bolted between them: 2 times if they slide freely,
 * 26 times if nothing gives, so about half of that.
 */
const DOUBLE = 13;

/** Either resists a change in length between two crossings, or bending over three. Both in N/m. */
export type Spring = { crossings: [number, number]; along: number } | { crossings: [number, number, number]; bending: number };

/** Numbers crossings so that connected ones stay close together, which keeps the equations narrow. */
const inOrder = (count: number, springs: Spring[]): Int32Array => {
  const beside = Array.from({ length: count }, () => new Set<number>());
  for (const { crossings } of springs) for (const a of crossings) for (const b of crossings) if (a !== b) beside[a]!.add(b);
  const place = new Int32Array(count).fill(-1);
  const walk = (from: number): number[] => {
    const [list, seen] = [[from], new Set([from])];
    for (const a of list) {
      for (const b of [...beside[a]!].sort((p, q) => beside[p]!.size - beside[q]!.size)) {
        if (seen.has(b)) continue;
        seen.add(b);
        list.push(b);
      }
    }
    return list;
  };
  let next = 0;
  for (let k = 0; k < count; k++) {
    // Starting at a far end makes the numbering run along the shell.
    if (place[k] === -1) for (const a of walk(walk(k).at(-1)!)) place[a] = next++;
  }
  return place;
};

/** How far every crossing moves (m, three numbers each) under a weight (N); small movements only. */
export const solve = (position: ArrayLike<number>, springs: Spring[], weight: ArrayLike<number>, held: Set<number>): Float64Array<ArrayBuffer> => {
  const count = weight.length;
  const place = inOrder(count, springs);
  const size = 3 * count;
  const width = 3 * springs.reduce((most, { crossings: c }) => Math.max(most, ...c.map((a) => Math.abs(place[a]! - place[c[0]!]!)), Math.abs(place[c[1]]! - place[c.at(-1)!]!)), 0) + 3;
  /** Lower half of the stiffness matrix: row by row, from the diagonal to the left. */
  const K = new Float64Array(size * width);
  const add = (row: number, column: number, value: number) => {
    if (row >= column) K[row * width + row - column]! += value;
  };
  for (const spring of springs) {
    const { crossings } = spring;
    const parts = crossings.length === 2 ? [-1, 1] : [1, -2, 1];
    const [a, b] = crossings;
    const direction = [0, 1, 2].map((c) => position[3 * b + c]! - position[3 * a + c]!);
    const length = Math.hypot(...direction);
    crossings.forEach((p, i) =>
      crossings.forEach((q, j) => {
        for (let c = 0; c < 3; c++) {
          for (let d = 0; d < 3; d++) {
            const share = 'along' in spring ? (spring.along * direction[c]! * direction[d]!) / length ** 2 : c === d ? spring.bending : 0;
            if (share !== 0) add(3 * place[p]! + c, 3 * place[q]! + d, share * parts[i]! * parts[j]!);
          }
        }
      })
    );
  }
  const moved = new Float64Array(size);
  for (let k = 0; k < count; k++) {
    moved[3 * place[k]! + 2] = held.has(k) ? 0 : -weight[k]!;
    // A crossing where laths are left out has nothing to hold it, nor any weight.
    for (let c = 0; c < 3; c++) K[(3 * place[k]! + c) * width]! += held.has(k) ? 1e15 : 1e-3;
  }

  // Cholesky: splits the matrix into a triangle and its mirror image, then solves both. Zeros at the start of a row stay
  // zero, so every row begins at its first number.
  const first = Int32Array.from({ length: size }, (_, i) => {
    let j = Math.max(0, i - width + 1);
    while (K[i * width + i - j] === 0) j++;
    return j;
  });
  for (let i = 0; i < size; i++) {
    const row = i * width + i;
    for (let j = first[i]!; j <= i; j++) {
      const other = j * width + j;
      let sum = K[row - j]!;
      for (let k = Math.max(first[i]!, first[j]!); k < j; k++) sum -= K[row - k]! * K[other - k]!;
      K[row - j] = i === j ? Math.sqrt(Math.max(sum, 1e-9)) : sum / K[j * width]!;
    }
  }
  for (let i = 0; i < size; i++) {
    for (let k = first[i]!; k < i; k++) moved[i]! -= K[i * width + i - k]! * moved[k]!;
    moved[i]! /= K[i * width]!;
  }
  for (let i = size - 1; i >= 0; i--) {
    moved[i]! /= K[i * width]!;
    for (let k = first[i]!; k < i; k++) moved[k]! -= K[i * width + i - k]! * moved[i]!;
  }
  return Float64Array.from({ length: size }, (_, n) => moved[3 * place[Math.floor(n / 3)]! + (n % 3)]!);
};

/** The cables that get longer. The others hang loose. */
export const pulling = (position: ArrayLike<number>, cables: [number, number][], moved: ArrayLike<number>): [number, number][] =>
  cables.filter(([a, b]) => [0, 1, 2].reduce((sum, c) => sum + (position[3 * b + c]! - position[3 * a + c]!) * (moved[3 * b + c]! - moved[3 * a + c]!), 0) > 0);

/** Largest movement under its own weight as a share of the height. Only counts the main laths. */
export const sag = (mats: Mats, [thickness, width]: LathSize, layers: 1 | 2 = 1, braced = true): number => {
  const { position, bends, squares, rings, held, matOf, size } = mats;
  const [t, w, h] = [thickness / 1000, width / 1000, LATH_SPACING * size];
  const along = (layers * STIFFNESS * t * w) / h;
  const bending = ((layers === 2 ? DOUBLE : 1) * STIFFNESS * w * t ** 3) / 12 / h ** 3;
  const weight = new Float64Array(matOf.length);
  const springs: Spring[] = [];
  const there = new Set<number>();
  const piece = (a: number, b: number) => a * 100_000 + b;
  for (const { from, to, layer } of visibleLaths(mats)) {
    if (layer > 1 || from[0] !== from[1]) continue;
    const [a, b] = [from[0], to[0]];
    there.add(piece(a, b));
    springs.push({ crossings: [a, b], along });
    for (const end of [a, b]) weight[end]! += (layers * WEIGHT * t * w * h) / 2;
  }
  for (let n = 0; n < bends.length; n += 3) {
    const [a, b, c] = [bends[n]!, bends[n + 1]!, bends[n + 2]!];
    if (there.has(piece(a, b)) && there.has(piece(b, c))) springs.push({ crossings: [a, b, c], bending });
  }
  for (const { crossings } of rings) crossings.forEach((a, n) => springs.push({ crossings: [a, crossings[(n + 1) % crossings.length]!], along }));

  const cables = braced ? squares.flatMap(([a, b, c, d]): [number, number][] => [[a, c], [b, d]]) : [];
  const lengths = cables.map(([a, b]) => size * Math.hypot(...[0, 1, 2].map((c) => position[3 * a + c]! - position[3 * b + c]!)));
  let pulled = new Set(cables);
  let most = 0;
  for (let round = 0; round < CABLE_ROUNDS; round++) {
    const bracing = cables.map((crossings, n): Spring => ({ crossings, along: (CABLE / lengths[n]!) * (pulled.has(crossings) ? 1 : LOOSE) }));
    const moved = solve(position, [...springs, ...bracing], weight, new Set(held.keys()));
    const before = most;
    most = 0;
    for (let k = 0; k < matOf.length; k++) most = Math.max(most, Math.hypot(moved[3 * k]!, moved[3 * k + 1]!, moved[3 * k + 2]!));
    if (cables.length === 0 || Math.abs(most - before) < 0.01 * most) break;
    pulled = new Set(pulling(position, cables, moved));
  }
  return most / mats.height;
};
