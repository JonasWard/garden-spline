import { type LathSize, STRETCH_LIMIT, THINNEST, tightShare, type Verdict } from './build';
import { type CuttingPlan, planCutting } from './cutting';
import type { Shell } from './genes';
import { Mats, STEPS } from './mat';

const SCALES = [8, 10, 12, 15, 20];
/** Tallest model, and the board its feet have to fit on (m). */
const [TALLEST, BOARD] = [1, 1.5];
/** Longest strip to buy (m). */
export const STRIP = 1;

/** Thickness and width (mm), and the stretch in percent it is assumed to take. Stiffest first. */
const MATERIALS = [
  { name: 'strips of lime or walnut, 0.5 × 3 mm', size: [0.5, 3], limit: 0.5 },
  { name: 'glass fibre rods, 1 mm thick', size: [1, 1], limit: 1 }
] as const;
/** Share of bends that may be tighter, and how far the height may be off with fewer laths. */
const [SPOTS, HEIGHT_OFF] = [0.02, 0.1];

export type ModelPlan = {
  scale: number;
  /** `null` if every material would break. */
  material: (typeof MATERIALS)[number] | null;
  /** In real measures; divide by the scale. */
  plan: CuttingPlan;
  /** Height as a share of the full shell's. */
  likeness: number;
  matches: boolean;
  /** Smallest radius the strips have to take (m). */
  radius: number;
  /** In real measures too: where the feet stand, and how high above the lowest one. */
  feet: { name: string; east: number; north: number; above: number }[];
};

/** More than this is too much for a weekend. */
const MANY_KNOTS = 150;
const NO_VERDICT: Verdict = { lath: THINNEST, layers: 1, tight: 0, sag: null, works: true };

/** Which laths to keep at the feet, least work first: short ones, whole ones, and all that hold a foot. */
const AT_FEET: ((mats: Mats) => [Iterable<number>, number])[] = [
  ({ feet }) => [feet, 3],
  ({ feet }) => [feet, Infinity],
  ({ held }) => [held.keys(), Infinity]
];

const raiseThin = (shell: Shell, every: number, atFeet: (typeof AT_FEET)[number]): Mats => {
  const mats = new Mats(shell);
  mats.thin(every, ...atFeet(mats));
  while (mats.steps < STEPS) mats.step();
  mats.measure();
  return mats;
};

/**
 * A table model with about every second or third lath. It is raised by itself, since fewer laths can settle differently, and gets
 * more laths at its feet until its height is right.
 */
export const planModel = (shell: Shell, full: Mats): ModelPlan => {
  const likenessOf = (mats: Mats) => mats.height / full.height;
  const isClose = (mats: Mats) => Math.abs(likenessOf(mats) - 1) <= HEIGHT_OFF;
  const thin = (every: number) => {
    let mats = raiseThin(shell, every, AT_FEET[0]!);
    for (const atFeet of AT_FEET.slice(1)) if (!isClose(mats)) mats = raiseThin(shell, every, atFeet);
    return mats;
  };
  let mats = thin(2);
  // Around a tower, every third lath only works out if their number can be divided by three.
  if (planCutting(mats, NO_VERDICT).bolts > MANY_KNOTS && full.around % 3 === 0) {
    const thinner = thin(3);
    if (isClose(thinner)) mats = thinner;
  }

  const spread = 2 * Math.max(...mats.feet.map((k) => Math.hypot(mats.position[3 * k]!, mats.position[3 * k + 1]!))) * mats.size;
  const scale = SCALES.find((s) => mats.height / s <= TALLEST && spread / s <= BOARD) ?? SCALES[SCALES.length - 1]!;
  /** A strip as the big lath that would come as close to breaking. */
  const asLath = ({ size, limit }: (typeof MATERIALS)[number]) => size.map((side) => (side * scale * STRETCH_LIMIT) / limit) as unknown as LathSize;
  const material = MATERIALS.find((each) => tightShare(mats, asLath(each)) <= SPOTS) ?? null;
  const heights = mats.feet.map((k) => mats.position[3 * k + 2]! * mats.size);
  const lowest = Math.min(...heights);
  const used = material ?? MATERIALS[MATERIALS.length - 1]!;
  const lath = asLath(used);
  const plan = planCutting(mats, { lath, layers: 1, tight: tightShare(mats, lath), sag: null, works: material !== null }, STRIP * scale);
  return {
    scale,
    material,
    plan,
    likeness: likenessOf(mats),
    matches: isClose(mats),
    radius: used.size[0] / 20 / used.limit,
    feet: plan.feet.map(({ name, east, north }, n) => ({ name, east, north, above: heights[n]! - lowest }))
  };
};
