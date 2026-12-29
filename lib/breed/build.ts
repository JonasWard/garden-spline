import { visibleLaths } from './laths';
import { LATH_SPACING, type Mats } from './mat';
import { sag } from './weight';

/** Thickness and width of ordinary laths (mm), thickest first. */
export const LATHS = [[30, 50], [25, 50], [20, 40], [15, 40], [12, 30]] as const;
export type LathSize = readonly [number, number];
export const THINNEST: LathSize = LATHS[LATHS.length - 1]!;

/** Stretch at the surface of a lath, in percent, that straight timber without knots takes: a radius of 100 × its thickness. */
export const STRETCH_LIMIT = 0.5;
/** Smallest radius for a lath of this thickness (m). */
export const smallestRadius = ([thickness]: LathSize): number => thickness / 20 / STRETCH_LIMIT;
/** Share of the bends that may be tighter; these few spots need a thinner lath or steam. */
const SPOTS = 0.01;

/** Stretch in percent at every crossing where a lath that is really there bends, and 0 elsewhere. */
export const stretch = (mats: Mats, [thickness, width]: LathSize): Float32Array => {
  const { position: P, normal, bends, size } = mats;
  const piece = (a: number, b: number) => a * 100_000 + b;
  const there = new Set(visibleLaths(mats).flatMap(({ from, to, layer }) => (layer < 2 && from[0] === from[1] ? [piece(from[0], to[0])] : [])));
  const result = new Float32Array(mats.matOf.length);
  for (let n = 0; n < bends.length; n += 3) {
    const [a, b, c] = [bends[n]!, bends[n + 1]!, bends[n + 2]!];
    if (!there.has(piece(a, b)) || !there.has(piece(b, c))) continue;
    const curve = [0, 1, 2].map((x) => (P[3 * a + x]! + P[3 * c + x]! - 2 * P[3 * b + x]!) / LATH_SPACING ** 2 / size);
    const flat = curve.reduce((sum, value, x) => sum + value * normal[3 * b + x]!, 0);
    const sideways = Math.sqrt(Math.max(0, curve.reduce((sum, value) => sum + value * value, 0) - flat * flat));
    // Half of each side in metres, in percent; both add up in one corner of the lath.
    result[b] = Math.max(result[b]!, (Math.abs(flat) * thickness + sideways * width) * 0.05);
  }
  return result;
};

/** Share of the crossings with a bend where this lath would be bent too tightly. */
export const tightShare = (mats: Mats, lath: LathSize): number => {
  const bent = stretch(mats, lath).filter((value) => value > 0);
  return bent.filter((value) => value > STRETCH_LIMIT).length / (bent.length || 1);
};

/** The thickest lath that can be bent into this shell. It is also the one that carries it best. */
export const lathFor = (mats: Mats): LathSize | null => LATHS.find((lath) => tightShare(mats, lath) <= SPOTS) ?? null;

/** Movement under its own weight that is still fine, as a share of the height. */
const SAG_LIMIT = 0.02;

export type Verdict = {
  lath: LathSize;
  /** Two layers of this lath with blocks between them, if one is too weak. */
  layers: 1 | 2;
  /** Share of the bends that are too tight. */
  tight: number;
  /** Sag as a share of the height; `null` if the bends alone ruled the shell out. */
  sag: number | null;
  works: boolean;
};

/**
 * Whether a finished shell can be built from laths, bolts and cable bracing. Wind, snow and buckling are not checked. The
 * weight takes longest and is skipped once the bends alone leave more {@link missing} than `goal`.
 */
export const judge = (mats: Mats, goal = Infinity): Verdict => {
  const lath = lathFor(mats) ?? THINNEST;
  const tight = tightShare(mats, lath);
  if (missing({ tight, sag: null }) > goal) return { lath, layers: 1, tight, sag: null, works: false };
  const single = sag(mats, lath);
  const layers = single <= SAG_LIMIT ? 1 : 2;
  const moved = layers === 1 ? single : sag(mats, lath, 2);
  return { lath, layers, tight, sag: moved, works: tight <= SPOTS && moved <= SAG_LIMIT };
};

/** How far a shell is from buildable: 0 when it is, and 1 more every time a value is another two times over its limit. */
export const missing = ({ tight, sag: moved }: Pick<Verdict, 'tight' | 'sag'>): number =>
  Math.max(0, Math.log2(tight / SPOTS)) + Math.max(0, Math.log2((moved ?? 0) / SAG_LIMIT));

/** The verdict in one sentence, with what stands in the way. */
export const explain = ({ lath: [thickness, width], layers, tight, sag: moved, works }: Verdict, height: number): string => {
  const laths = `${thickness} × ${width} mm laths${layers === 2 ? ' in two layers' : ''}`;
  if (works) return `Can be built from ${laths}, braced with cables. Wind, snow and buckling are not checked.`;
  const reasons = [
    tight > SPOTS && `${Math.max(2, Math.round(tight * 100))}% of the bends are too tight, even for ${laths}`,
    // Beyond this the sum no longer says how far, only that it fails.
    moved !== null && moved > SAG_LIMIT && (moved > 0.2 ? 'it can’t carry its own weight' : `it sags ${Math.round(moved * height * 100)} cm under its own weight`)
  ];
  return `Can’t be built yet: ${reasons.filter(Boolean).join(', and ')}.`;
};
