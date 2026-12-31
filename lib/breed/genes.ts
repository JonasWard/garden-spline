/**
 * A shell is one garden and one to three mats, or one tower: a mat rolled into a tube. Every one is a row of numbers
 * from 0 to 63, so changing, crossing and sharing works on plain rows, whatever a number stands for. A large shell is
 * the same design at 1.5 times the size.
 */
export type Shell = { garden: number; tower: boolean; large: boolean; mats: number[][] };

export const GARDENS = ['Flat', 'Slope', 'Hollow'] as const;

const FEET = 8;
/** Position of each gene in the row; eight feet of two numbers each follow. */
const GENES = [
  'feet', 'size', 'lobes', 'sharpness', 'length', 'turn', 'grain', 'push', 'twist', 'trunk', 'opening', 'openingX', 'openingY',
  'direction', 'distance', 'rhythm', 'rhythmTurn', 'rhythmWaves', 'openness', 'doubling'
] as const;
type Gene = (typeof GENES)[number];
export const MAT_LENGTH = GENES.length + FEET * 2;
const TOWER_GENES = [
  'around', 'tall', 'base', 'waist', 'waistAt', 'top', 'leanX', 'leanY', 'feet', 'arch', 'petals', 'petal', 'turn', 'rhythm', 'openness', 'doubling'
] as const;
type TowerGene = (typeof TOWER_GENES)[number];
const rowLength = (tower: boolean) => (tower ? TOWER_GENES.length : MAT_LENGTH);

/** Turning past the end arrives at the start again. */
const AROUND: Gene[] = ['turn', 'grain'];

export type Random = () => number;

export type MatPlan = ReturnType<typeof readMat>;

const readMat = (row: number[], mats: number) => {
  const part = (gene: Gene) => row[GENES.indexOf(gene)]! / 63;
  const between = (gene: Gene, low: number, high: number) => low + part(gene) * (high - low);
  const trunk = part('trunk') > 0.8;
  const size = between('size', 4.6, 7.2) / Math.sqrt(1 + (mats - 1) * 0.45);
  const count = 3 + Math.round(part('feet') * (trunk ? 3 : FEET - 3));
  const push = between('push', 0.1, trunk ? 0.28 : 0.38);
  const feet = Array.from({ length: count }, (_, f): { push: number; lift: number } | null => {
    const [how, height] = [row[GENES.length + 2 * f]! / 63, row[GENES.length + 2 * f + 1]! / 63];
    if (trunk) return { push: push * (0.7 + how * 0.5), lift: size * (0.32 + height * 0.14) };
    if (how < 0.1 && f > 1) return null;
    return { push: push * (0.6 + how * 0.7), lift: height > 0.75 && mats === 1 ? (height - 0.7) * 8 : 0 };
  });
  return {
    // Outline: a lobe for every foot around the centre, stretched along one axis.
    size,
    lobes: between('lobes', 0.05, 0.6),
    sharpness: between('sharpness', 0.6, 2.6),
    length: between('length', 0.75, 1.35),
    turn: part('turn') * 2 * Math.PI,
    /** Direction of the laths. */
    grain: (part('grain') * Math.PI) / 2,
    twist: between('twist', -1, 1) * Math.abs(between('twist', -1, 1)) * (trunk ? 0.3 : 0.9),
    x: Math.cos(part('direction') * 2 * Math.PI) * size * between('distance', 1, 1.5),
    y: Math.sin(part('direction') * 2 * Math.PI) * size * between('distance', 1, 1.5),
    opening:
      part('opening') > 0.7 && !trunk
        ? {
            x: between('openingX', -0.35, 0.35) * size,
            y: between('openingY', -0.35, 0.35) * size,
            radius: size * (part('opening') - 0.6) * 0.6
          }
        : null,
    /** Middle on the ground and the tips up, like an open flower. */
    trunk,
    /** How the laths gather and spread: in waves across the mat, or in rings around its middle. */
    rhythm: {
      // About a third of the mats keep an even pattern.
      strength: Math.max(0, between('rhythm', -0.5, 1)),
      turn: part('rhythmTurn') * Math.PI,
      waves: between('rhythmWaves', 0.4, 2.2),
      rings: part('rhythmTurn') > 0.6,
      openness: part('openness')
    },
    /** Share of the bend limit from which laths are doubled; `null` for a single layer everywhere. */
    doubleFrom: part('doubling') > 0.45 ? between('doubling', 1.6, 0.5) : null,
    /** `null` where a tip hangs free. */
    feet
  };
};

/** Radius of a mat's outline in one direction, before stretching. */
export const outlineRadius = (plan: MatPlan, angle: number): number => {
  const lobe = Math.abs(Math.cos((plan.feet.length * (angle - plan.turn)) / 2));
  return plan.size * (1 - plan.lobes + plan.lobes * lobe ** plan.sharpness);
};

export const isInside = (plan: MatPlan, x: number, y: number, margin = 0): boolean => {
  const [u, v] = [x / plan.length, y * plan.length];
  return Math.hypot(u, v) <= outlineRadius(plan, Math.atan2(v, u)) + margin;
};

/** Where foot number `f` is on the flat mat, from its centre. */
export const footPlace = (plan: MatPlan, f: number): [number, number] => {
  const angle = plan.turn + (f * 2 * Math.PI) / plan.feet.length;
  return [Math.cos(angle) * plan.size * plan.length, (Math.sin(angle) * plan.size) / plan.length];
};

/**
 * The mats of a shell, lying like leaves: the first in the middle, later ones beside it and partly on top. A tip that
 * lies over an earlier mat is not held but rests on it, since a foot there would have to go through.
 */
export const readShell = ({ mats }: Shell): MatPlan[] => {
  const plans = mats.map((row) => readMat(row, mats.length));
  const [first, second, third] = plans;
  [first!.x, first!.y] = [0, 0];
  if (third && third.x * second!.x + third.y * second!.y > 0) [third.x, third.y] = [-third.x, -third.y];
  plans.forEach((plan, m) => {
    plan.feet = plan.feet.map((foot, f) => {
      const [x, y] = footPlace(plan, f);
      const covers = (other: MatPlan) => isInside(other, plan.x + x * 0.8 - other.x, plan.y + y * 0.8 - other.y, 0.3);
      return plans.slice(0, m).some(covers) ? null : foot;
    });
  });
  const [x, y] = [plans.reduce((sum, p) => sum + p.x, 0) / plans.length, plans.reduce((sum, p) => sum + p.y, 0) / plans.length];
  for (const plan of plans) [plan.x, plan.y] = [plan.x - x, plan.y - y];
  return plans;
};

export type TowerPlan = ReturnType<typeof readTower>;

/** A tube of diagonal laths. Radii are shares of its radius at rest; towards 1.4 the laths would lie flat. */
export const readTower = (row: number[]) => {
  const part = (gene: TowerGene) => row[TOWER_GENES.indexOf(gene)]! / 63;
  const between = (gene: TowerGene, low: number, high: number) => low + part(gene) * (high - low);
  /** Zero for part of the range, so plain edges and upright towers are common. */
  const sometimes = (gene: TowerGene, from: number, high: number) => Math.max(0, between(gene, from, high));
  const lean = (gene: TowerGene) => Math.sign(part(gene) - 0.5) * Math.max(0, Math.abs(between(gene, -1, 1)) - 0.5) * 4;
  return {
    /** Laths in each direction, always even. */
    around: 2 * Math.round(between('around', 8, 15)),
    /** Rows of crossings from bottom to top. */
    tall: Math.round(between('tall', 12, 24)),
    base: between('base', 0.4, 1.2),
    waist: between('waist', 0.3, 0.9),
    waistAt: between('waistAt', 0.45, 0.72),
    top: between('top', 0.25, 1.36),
    lean: [lean('leanX'), lean('leanY')] as const,
    feet: Math.round(between('feet', 2, 6)),
    /** How far the openings between the feet, and between the petals at the top, reach as shares of the height. */
    arch: sometimes('arch', -0.12, 0.4),
    petals: Math.round(between('petals', 2, 7)),
    petal: sometimes('petal', -0.18, 0.42),
    turn: part('turn') * 2 * Math.PI,
    rhythm: { strength: sometimes('rhythm', -0.5, 1), waves: between('rhythm', 0.6, 3), openness: part('openness') },
    doubleFrom: part('doubling') > 0.45 ? between('doubling', 1.6, 0.5) : null
  };
};

/** Where a tower starts above its feet and ends below its petals at this angle, as shares of its height. */
export const towerEdges = (plan: TowerPlan, angle: number): [number, number] => {
  // Feet keep some width, so that every one has crossings on the ground.
  const arch = plan.arch * Math.max(0, (Math.abs(Math.sin((plan.feet * (angle - plan.turn)) / 2)) ** 0.8 - 0.55) / 0.45);
  const petal = plan.petal * (1 - Math.abs(Math.cos((plan.petals * (angle - plan.turn)) / 2)) ** 1.2);
  return [arch, 1 - petal];
};

const pick = (random: Random, count: number) => Math.min(Math.floor(random() * count), count - 1);

export const randomShell = (random: Random, garden = pick(random, GARDENS.length), tower = false, large = false): Shell => {
  const count = tower ? 1 : [1, 1, 1, 2, 3][pick(random, 5)]!;
  const row = () => Array.from({ length: rowLength(tower) }, () => pick(random, 64));
  return { garden, tower, large, mats: Array.from({ length: count }, row) };
};

/** A relative: `wild` from 0 (nearly the same) to about 1.5. */
export const mutate = ({ garden, tower, large, mats }: Shell, wild: number, random: Random): Shell => {
  const next = mats.map((row) =>
    row.map((value, i) => {
      if (random() > 0.25 + wild * 0.4) return value;
      const moved = Math.round(value + (random() + random() - 1) * 40 * wild);
      const turns = tower ? TOWER_GENES[i] === 'turn' : AROUND.includes(GENES[i]!);
      return turns ? (moved + 128) % 64 : Math.max(0, Math.min(63, moved));
    })
  );
  if (!tower && random() < wild * 0.2) {
    if (next.length < 3 && random() < 0.6) {
      const sister = [...next[pick(random, next.length)]!];
      for (const gene of ['direction', 'distance', 'turn'] as const) sister[GENES.indexOf(gene)] = pick(random, 64);
      next.push(sister);
    } else if (next.length > 1) next.pop();
  }
  return { garden, tower, large, mats: next };
};

/** A child of two shells of the same family: runs of genes from one or the other, so whole features are passed on. */
export const cross = (a: Shell, b: Shell, random: Random): Shell => {
  const count = (random() < 0.5 ? a : b).mats.length;
  return {
    garden: a.garden,
    tower: a.tower,
    large: a.large,
    mats: Array.from({ length: count }, (_, m) => {
      const parents = [a, b].map(({ mats }) => mats[m % mats.length]!);
      let from = pick(random, 2);
      return parents[0]!.map((_, i) => {
        if (random() < 0.2) from = 1 - from;
        return parents[from]![i]!;
      });
    })
  };
};

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** The first letter counts through the gardens: with mats, with a tower, and the same again for large shells. */
export const toCode = ({ garden, tower, large, mats }: Shell): string =>
  [garden + GARDENS.length * (Number(tower) + 2 * Number(large)), ...mats.flat()].map((v) => LETTERS[v]).join('');

export const fromCode = (code: string | null): Shell | null => {
  if (!code) return null;
  const [first, ...genes] = [...code].map((letter) => LETTERS.indexOf(letter));
  const [garden, kind] = [first! % GARDENS.length, Math.floor(first! / GARDENS.length)];
  const [tower, large] = [kind % 2 === 1, kind >= 2];
  const length = rowLength(tower);
  const count = genes.length / length;
  if (genes.includes(-1) || !GARDENS[garden] || kind > 3 || !(tower ? [1] : [1, 2, 3]).includes(count)) return null;
  return { garden, tower, large, mats: Array.from({ length: count }, (_, m) => genes.slice(m * length, (m + 1) * length)) };
};
