import { judge, stretch, STRETCH_LIMIT, type Verdict } from './build';
import { joinAt, LONGEST } from './joints';
import { chain, type Piece, RING, visibleLaths } from './laths';
import { LATH_SPACING, type Mats } from './mat';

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
  /** What to saw, from its start to its end, and the same again for a second layer. */
  parts: { name: string; length: number }[];
  /** Stretches over which two parts overlap, for every layer. */
  joints: number[][];
  /** Its stretches between crossings on the flat mat; for a ring, where it is tied on. */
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

export type CuttingPlan = {
  verdict: Verdict;
  height: number;
  laths: Lath[];
  feet: Foot[];
  bolts: number;
  /** Between two layers, one in the middle of every stretch. */
  blocks: number;
  /** Lengths of the bracing (m), each running diagonally over a whole row of squares. */
  cables: number[];
  /** Crossings on the flat mat where a lath bends more than it should. */
  spots: { mat: number; place: Point }[];
  seam: number | null;
  mats: number;
  /** Between crossings (m). */
  spacing: number;
};

/** Cable for fastening at each end (m). */
const FASTENING = 0.15;

const LAYER_NAMES = ['B', 'A', 'D', 'D', 'R'] as const;

/** Everything needed to saw, lay out and raise a finished shell. */
export const planCutting = (shell: Mats, verdict: Verdict = judge(shell), longest = LONGEST): CuttingPlan => {
  const { matOf, size, squares } = shell;
  const [P, flat] = [shell.position.map((value) => value * size), shell.flat.map((value) => value * size)];
  const seam = shell.seam === null ? null : shell.seam * size;
  const spacing = LATH_SPACING * size;
  const pieces = visibleLaths(shell);
  const bends = stretch(shell, verdict.lath);
  /** Waist and top of a tower can fall on the same crossings; one ring is enough there. */
  const rings = shell.rings.filter(({ crossings }, n) => !shell.rings.slice(0, n).some((other) => other.crossings[0] === crossings[0]));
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
  const wrap = (x: number) => (seam === null ? x : (x + seam) % seam);
  const between = ({ from, to }: Lath['pieces'][number], share: number): Point => [wrap(from[0] + (to[0] - from[0]) * share), from[1] + (to[1] - from[1]) * share];
  const most = Math.floor((longest - 2 * OVERHANG) / spacing);
  /** Joints so far, to keep them apart. */
  const joined: { mat: number; layer: number; second: number; at: Point }[] = [];
  /** Doubled laths are only for looks where everything is double. */
  const layers = verdict.layers === 2 ? [0, 1] : [0, 1, 2, 3];

  const laths = layers.flatMap((layer) =>
    chain(pieces.filter((piece) => piece.layer === layer)).map((whole): Lath => {
      const mat = matOf[whole[0]!.from[0]]!;
      const name = number(mat, LAYER_NAMES[layer]!);
      const onMat = whole.map(onFlat);
      const tightness = (n: number) => Math.max(...[whole[n]!.from, whole[n]!.to].flat().map((crossing) => bends[crossing]! / STRETCH_LIMIT));
      const joints = Array.from({ length: verdict.layers }, (_, second) => {
        const isBeside = (n: number) => {
          const [x, y] = between(onMat[n]!, 0.5);
          return joined.some((other) => {
            if (other.mat !== mat || other.layer !== layer) return false;
            const across = Math.abs(other.at[0] - x);
            const distance = Math.hypot(seam === null ? across : Math.min(across, seam - across), other.at[1] - y) / spacing;
            // In the same layer only the neighbours count, in the other one only the lath itself.
            return other.second === second ? distance < 1.1 : distance < 0.1;
          });
        };
        const list = joinAt(whole.length, most, tightness, isBeside);
        for (const n of list) joined.push({ mat, layer, second, at: between(onMat[n]!, 0.5) });
        return list;
      });
      return {
        name,
        mat,
        layer: LAYER_NAMES[layer]!,
        length: whole.length * spacing + 2 * OVERHANG,
        parts: joints.flatMap((list, second) =>
          [0, ...list].map((from, n) => ({
            name: `${name}${second ? '/2' : ''}${list.length > 0 ? String.fromCharCode(97 + n) : ''}`,
            length: ((list[n] ?? whole.length - 1) + 1 - from) * spacing + 2 * OVERHANG
          }))
        ),
        joints,
        pieces: onMat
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
    const name = number(0, LAYER_NAMES[RING]!);
    laths.push({ name, mat: 0, layer: 'R', length, parts: [{ name, length }], joints: [], pieces: tied.map(onFlat) });
  }

  const placeName = (mat: number, [x, y]: Point) => `${mat}:${Math.round(x * 1000) % Math.round((seam ?? 1e6) * 1000)}:${Math.round(y * 1000)}`;
  /** Laths can meet at the ends and in the middle of a stretch, where one more runs between two others. */
  const meetings = (layer: Lath['layer']) =>
    new Set(laths.filter((lath) => lath.layer === layer).flatMap(({ mat, pieces }) => pieces.flatMap((piece) => [0, 0.5, 1].map((share) => placeName(mat, between(piece, share))))));
  const above = meetings('A');
  const bolted = new Set([...meetings('B')].filter((place) => above.has(place)));
  // Both ends of an overlap need a bolt, also where the lath that would cross there is left out.
  for (const { mat, joints, pieces } of laths) for (const n of joints.flat()) for (const share of [0, 1]) bolted.add(placeName(mat, between(pieces[n]!, share)));

  const diagonals = squares.flatMap(([a, b, c, d]): Piece[] => [
    { from: [a, a], to: [c, c], layer: 0 },
    { from: [b, b], to: [d, d], layer: 1 }
  ]);
  const cables = [0, 1].flatMap((direction) =>
    chain(diagonals.filter(({ layer }) => layer === direction)).map((whole) =>
      whole.reduce((sum, { from: [a], to: [b] }) => sum + Math.hypot(...[0, 1, 2].map((c) => P[3 * a + c]! - P[3 * b + c]!)), 2 * FASTENING)
    )
  );

  const feet = shell.feet.map((k, n): Foot => {
    const [east, north, height] = [P[3 * k]!, P[3 * k + 1]!, P[3 * k + 2]!];
    return {
      name: `F${n + 1}`,
      mat: matOf[k]!,
      place: [flat[2 * k]!, flat[2 * k + 1]!],
      east,
      north,
      lift: Math.max(0, height - shell.ground(east / size, north / size) * size)
    };
  });
  return {
    verdict,
    height: shell.height,
    laths,
    feet,
    bolts: bolted.size,
    blocks: verdict.layers === 2 ? laths.reduce((sum, { layer, pieces }) => sum + (layer === 'R' ? 0 : pieces.length), 0) : 0,
    cables,
    spots: matOf.flatMap((mat, k) => (bends[k]! > STRETCH_LIMIT ? [{ mat, place: [flat[2 * k]!, flat[2 * k + 1]!] as const }] : [])),
    seam,
    mats,
    spacing
  };
};

/** Pieces of equal length together, longest first. */
export const byLength = (laths: { length: number; name: string }[]): { length: number; names: string[] }[] => {
  const groups = new Map<number, string[]>();
  for (const { length, name } of laths) {
    const centimetres = Math.round(length * 100);
    groups.set(centimetres, [...(groups.get(centimetres) ?? []), name]);
  }
  return [...groups].sort((a, b) => b[0] - a[0]).map(([centimetres, names]) => ({ length: centimetres / 100, names }));
};
