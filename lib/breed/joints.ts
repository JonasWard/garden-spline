/** Longest piece to buy, and to saw (m). */
export const LONGEST = 4;

/** Every joint costs something, a bend that uses up the limit twice that, and a joint right beside another a lot. */
const [JOINT, TIGHT, BESIDE] = [2, 4, 50];

/**
 * Where to join a lath that is too long: the stretches between crossings, counted from its start, over which one piece
 * overlaps the next. `tightness` is the bend there as a share of the limit, `isBeside` tells of joints in neighbours.
 */
export const joinAt = (stretches: number, most: number, tightness: (n: number) => number, isBeside: (n: number) => boolean): number[] => {
  if (stretches <= most) return [];
  /** Cheapest way to get to a joint at every stretch. */
  const best: { cost: number; joints: number[] }[] = [];
  for (let n = 1; n < stretches - 1; n++) {
    const before = best.filter(({ joints }) => joints.at(-1)! <= n - 2 && joints.at(-1)! >= n + 1 - most);
    if (n + 1 <= most) before.push({ cost: 0, joints: [] });
    if (before.length === 0) continue;
    const { cost, joints } = before.reduce((a, b) => (b.cost < a.cost ? b : a));
    best.push({ cost: cost + JOINT + TIGHT * tightness(n) ** 2 + (isBeside(n) ? BESIDE : 0), joints: [...joints, n] });
  }
  return best.filter(({ joints }) => stretches - joints.at(-1)! <= most).reduce((a, b) => (b.cost < a.cost ? b : a)).joints;
};

/** Wood lost to every saw cut (m). */
const CUT = 0.003;

/** How many full lengths to buy for all pieces: the longest first, each from the first length with enough left. */
export const lengthsToBuy = (pieces: number[], longest = LONGEST): number => {
  const left: number[] = [];
  for (const piece of [...pieces].sort((a, b) => b - a)) {
    const from = left.findIndex((rest) => rest >= piece);
    if (from >= 0) left[from]! -= piece + CUT;
    else left.push(longest - piece - CUT);
  }
  return left.length;
};
