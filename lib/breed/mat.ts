import { footPlace, isInside, type MatPlan, readShell, readTower, type Shell, type TowerPlan } from './genes';

/** Distance between laths (m). */
export const LATH_SPACING = 0.5;
/** Steps until a shell has been raised and has come to rest. */
export const STEPS = 280;

/** Rough rules of thumb for a 5 × 3 cm lath: stretch at its surface, in percent, when bent. */
const LATH_WIDTH = 0.05;
const LATH_THICKNESS = 0.03;
export const TIGHT_BEND = 0.7;

const FASTEST_PUSH = 0.045;
const DAMPING = 0.93;
const ROUNDS = 10;
const TRUE_UP_ROUNDS = 400;
/** Distance kept between two mats, about two layers of laths (m). */
const GAP = 0.12;

/** Height of the ground for each garden. */
export const groundHeight = (garden: number, x: number, y: number): number => {
  if (garden === 1) return 2.2 * Math.tanh((x + 0.4 * y) / 9);
  if (garden === 2) return 2.6 * (1 - Math.exp(-(x * x + y * y) / 90)) - 1.2;
  return 0;
};

/** At least every second lath stays; with fewer, a mat falls apart into its outline. */
const OPENEST = 0.25;

/** An even pattern is 0.6. Laths always gather towards the feet, where the forces run together. */
const lathDensity = (plan: MatPlan, x: number, y: number): number => {
  const { rhythm, size, feet, trunk } = plan;
  if (rhythm.strength === 0) return 0.6;
  const place = rhythm.rings ? Math.hypot(x, y) : x * Math.cos(rhythm.turn) + y * Math.sin(rhythm.turn);
  const wave = Math.cos((place / size) * rhythm.waves * Math.PI);
  const base = 0.75 - rhythm.openness * 0.5 + rhythm.strength * 0.45 * wave;
  const near = feet.map((foot, f) => {
    if (!foot) return 0;
    const [fx, fy] = footPlace(plan, f);
    return Math.exp(-((x - fx) ** 2 + (y - fy) ** 2) / 2);
  });
  return Math.max(OPENEST, Math.min(1, base + 0.5 * Math.max(...near, trunk ? Math.exp(-(x * x + y * y) / 2) : 0)));
};

/** Whether the line from `a` to `b` passes through triangle `p`, `q`, `r` (offsets into `P`). */
const passesThrough = (P: Float64Array, a: number, b: number, p: number, q: number, r: number): boolean => {
  /** Six times the volume of a tetrahedron; its sign tells on which side the last corner lies. */
  const side = (i: number, j: number, k: number, l: number): number => {
    const [ux, uy, uz] = [P[j]! - P[i]!, P[j + 1]! - P[i + 1]!, P[j + 2]! - P[i + 2]!];
    const [vx, vy, vz] = [P[k]! - P[i]!, P[k + 1]! - P[i + 1]!, P[k + 2]! - P[i + 2]!];
    const [wx, wy, wz] = [P[l]! - P[i]!, P[l + 1]! - P[i + 1]!, P[l + 2]! - P[i + 2]!];
    return ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx);
  };
  if (side(p, q, r, a) * side(p, q, r, b) >= 0) return false;
  const [one, two, three] = [side(a, b, p, q), side(a, b, q, r), side(a, b, r, p)];
  return (one > 0 && two > 0 && three > 0) || (one < 0 && two < 0 && three < 0);
};

/**
 * Flat cut mats that bend up when their feet are pushed in. Laths keep their length and turn freely where they cross;
 * the only force is their resistance to bending. Always the same number of equal steps, so a shell is repeatable.
 */
export class Mats {
  readonly garden: number;
  /** A large shell is simulated at normal size, on ground that is shrunk to match; this enlarges the result. */
  readonly size: number;
  /** x, y, z of every crossing, before enlarging by {@link size}. */
  readonly position: Float64Array;
  /** Pairs of crossings joined by a piece of lath. */
  readonly laths: number[] = [];
  /** 0 for laths underneath and 1 for those crossing on top, one per piece. */
  readonly layer: number[] = [];
  readonly normal: Float32Array;
  /** Stretch at the lath surface in percent, at every crossing. */
  readonly bend: Float32Array;
  /** Crossings held on a pole or on the ground. */
  readonly feet: number[] = [];
  readonly matOf: number[] = [];
  /** Column and row of every crossing on its own mat, two numbers each. */
  readonly lattice: number[] = [];
  /** Place of every crossing on the flat mat (m), along its laths; a tower is unrolled. Two numbers each. */
  readonly flat: number[] = [];
  /** Laths in each direction of a tower. */
  around = 0;
  /** Width of the unrolled mat of a tower, where its left and right edges meet (m). */
  seam: number | null = null;
  /** How many laths there are around every crossing, from {@link OPENEST} to 1 (dense). */
  readonly density: number[] = [];
  /** Share of the bend limit from which laths of each mat are doubled. */
  readonly doubleFrom: (number | null)[];
  /**
   * Hold a tower at its waist and top. `crossings` go around in order; `pull` says where these and the rows above and
   * below are drawn to, since a single row would give way. Height is left free.
   */
  readonly rings: { crossings: number[]; pull: Map<number, [number, number]> }[] = [];
  /** Next crossings to the right, left, front and back of every crossing. */
  readonly neighbours: (readonly (number | undefined)[])[] = [];
  /** Corners of the squares between laths, for telling where one mat meets another. */
  readonly squares: [number, number, number, number][] = [];
  steps = 0;
  /** Whether {@link thin} has left only the laths for a table model. */
  thinned = false;
  /** Crossings without any lath; they follow their neighbours. */
  private readonly loose: number[] = [];

  /** Three crossings in a row on every lath. */
  readonly bends: number[] = [];
  /** Crossings kept in place, and where. */
  readonly held = new Map<number, [number, number, number]>();
  private readonly free: Uint8Array;
  private readonly velocity: Float64Array;
  private readonly before: Float64Array;
  private speed = 0;

  constructor(shell: Shell) {
    this.garden = shell.garden;
    this.size = shell.large ? 1.5 : 1;
    const start: number[] = [];
    if (shell.tower) {
      const plan = readTower(shell.mats[0]!);
      this.doubleFrom = [plan.doubleFrom];
      this.rollUp(plan, start);
    } else {
      const plans = readShell(shell);
      this.doubleFrom = plans.map((plan) => plan.doubleFrom);
      plans.forEach((plan, m) => this.layOut(plan, m, start));
    }
    this.position = Float64Array.from(start);
    this.velocity = new Float64Array(start.length);
    this.before = new Float64Array(start.length);
    this.normal = new Float32Array(start.length);
    this.bend = new Float32Array(start.length / 3);
    this.free = new Uint8Array(start.length / 3).fill(1);
    for (const k of this.held.keys()) this.free[k] = 0;
  }

  /**
   * Keeps every second or third lath and, up to `reach` crossings away, those that run through the crossings in `through`. Bends are only resisted where laths
   * remain, so the shell finds its own shape, as a table model would.
   */
  thin(every: number, through: Iterable<number>, reach: number) {
    const wanted = new Set<string>();
    for (const k of through) {
      for (const layer of [0, 1]) {
        for (const side of [0, 1]) {
          // Neighbours are listed as right, left, front and back.
          for (let [n, steps] = [k as number | undefined, 0]; n !== undefined && steps <= reach && !wanted.has(`${layer}${side}:${n}`); steps++) {
            wanted.add(`${layer}${side}:${n}`);
            n = this.neighbours[n]![2 * layer + side];
          }
        }
      }
    }
    const stays = this.layer.map((layer, n) => {
      const [a, b] = [this.laths[2 * n]!, this.laths[2 * n + 1]!];
      const isWanted = [0, 1].some((side) => wanted.has(`${layer}${side}:${a}`) && wanted.has(`${layer}${side}:${b}`));
      return this.lattice[2 * a + 1 - layer]! % every === 0 || isWanted;
    });
    this.dropDangling(stays);
    const [laths, layers] = [this.laths.filter((_, n) => stays[Math.floor(n / 2)]), this.layer.filter((_, n) => stays[n])];
    const piece = (a: number, b: number) => a * 100_000 + b;
    const there = new Set(layers.map((_, n) => piece(laths[2 * n]!, laths[2 * n + 1]!)));
    const bends: number[] = [];
    for (let n = 0; n < this.bends.length; n += 3) {
      const [a, b, c] = [this.bends[n]!, this.bends[n + 1]!, this.bends[n + 2]!];
      if (there.has(piece(a, b)) && there.has(piece(b, c))) bends.push(a, b, c);
    }
    this.laths.splice(0, Infinity, ...laths);
    this.layer.splice(0, Infinity, ...layers);
    this.bends.splice(0, Infinity, ...bends);
    const used = new Set(laths);
    this.matOf.forEach((_, k) => {
      if (used.has(k)) return;
      this.loose.push(k);
      if (this.held.delete(k)) this.free[k] = 1;
    });
    this.thinned = true;
  }

  /** Takes out laths that cross fewer than two others, unless one stands on a foot, until none are left. */
  private dropDangling(stays: boolean[]) {
    for (let dropped = true; dropped; ) {
      dropped = false;
      const pieces = this.layer.flatMap((layer, n) => (stays[n] ? [{ n, layer, a: this.laths[2 * n]!, b: this.laths[2 * n + 1]! }] : []));
      const from = new Map(pieces.map((piece) => [`${piece.layer}:${piece.a}`, piece]));
      const inner = new Set(pieces.map(({ layer, b }) => `${layer}:${b}`));
      const runsThrough = (k: number, layer: number) => from.has(`${layer}:${k}`) || inner.has(`${layer}:${k}`);
      for (const first of pieces) {
        if (inner.has(`${first.layer}:${first.a}`)) continue;
        const [whole, crossings] = [[first.n], [first.a, first.b]];
        for (let next = from.get(`${first.layer}:${first.b}`); next; next = from.get(`${next.layer}:${next.b}`)) {
          whole.push(next.n);
          crossings.push(next.b);
        }
        const ties = crossings.filter((k) => runsThrough(k, 1 - first.layer)).length;
        if (ties >= 2 || crossings.some((k) => this.feet.includes(k))) continue;
        for (const n of whole) stays[n] = false;
        dropped = true;
      }
    }
  }

  private followNeighbours() {
    const P = this.position;
    const loose = new Set(this.loose);
    for (const k of this.loose) {
      const near = this.neighbours[k]!.filter((n): n is number => n !== undefined && !loose.has(n));
      for (let c = 0; c < 3 && near.length > 0; c++) P[3 * k + c] = near.reduce((sum, n) => sum + P[3 * n + c]!, 0) / near.length;
    }
  }

  /** Height of the ground, in the same measure as {@link position}. */
  ground(x: number, y: number): number {
    return groundHeight(this.garden, x * this.size, y * this.size) / this.size;
  }

  private layOut(plan: MatPlan, mat: number, start: number[]) {
    const h = LATH_SPACING;
    const first = start.length / 3;
    const reach = Math.ceil((plan.size * Math.max(plan.length, 1 / plan.length)) / h) + 1;
    const [cos, sin] = [Math.cos(plan.grain), Math.sin(plan.grain)];
    const index = new Map<string, number>();
    const flat: [number, number, number, number][] = [];
    for (let j = -reach; j <= reach; j++) {
      for (let i = -reach; i <= reach; i++) {
        const [x, y] = [(i * cos - j * sin) * h, (i * sin + j * cos) * h];
        if (!isInside(plan, x, y)) continue;
        if (plan.opening && Math.hypot(x - plan.opening.x, y - plan.opening.y) < plan.opening.radius) continue;
        if (plan.trunk && Math.hypot(x, y) < 0.55) continue;
        index.set(`${i},${j}`, first + flat.length);
        flat.push([x, y, i, j]);
      }
    }
    const at = (i: number, j: number) => index.get(`${i},${j}`);

    flat.forEach(([x, y, i, j], n) => {
      const k = first + n;
      const around = [at(i + 1, j), at(i - 1, j), at(i, j + 1), at(i, j - 1)] as const;
      this.neighbours.push(around);
      this.matOf.push(mat);
      this.lattice.push(i, j);
      this.flat.push(i * h, j * h);
      this.density.push(lathDensity(plan, x, y));
      const corner = at(i + 1, j + 1);
      if (around[0] !== undefined && around[2] !== undefined && corner !== undefined) this.squares.push([k, around[0], corner, around[2]]);
      for (const [layer, next, previous] of [[0, around[0], around[1]], [1, around[2], around[3]]] as const) {
        if (next === undefined) continue;
        this.laths.push(k, next);
        this.layer.push(layer);
        if (previous !== undefined) this.bends.push(previous, k, next);
      }
      // A slight dome, so that every mat knows which way is up; later mats start on top.
      const edge = Math.hypot(x / plan.length, y * plan.length) / plan.size;
      const [px, py] = [x + plan.x, y + plan.y];
      const height = plan.trunk ? 0.5 * edge * edge : 0.5 * (1 - edge * edge);
      start.push(px, py, this.ground(px, py) + 0.1 + height + mat * 0.3);
    });

    const hold = (n: number, x: number, y: number, lift: number) => {
      const [px, py] = [x + plan.x, y + plan.y];
      this.held.set(first + n, [px, py, this.ground(px, py) + lift]);
    };
    plan.feet.forEach((foot, f) => {
      if (!foot) return;
      const [tx, ty] = footPlace(plan, f);
      const nearest = flat
        .map(([x, y], n) => [Math.hypot(x - tx, y - ty), n] as const)
        .sort((a, b) => a[0] - b[0])
        .slice(0, 2);
      if (nearest.length < 2) return;
      const [cx, cy] = flat[nearest[0]![1]]!;
      const [c, s] = [Math.cos(plan.twist), Math.sin(plan.twist)];
      const [fx, fy] = [(cx * c - cy * s) * (1 - foot.push), (cx * s + cy * c) * (1 - foot.push)];
      this.feet.push(first + nearest[0]![1]);
      for (const [, n] of nearest) {
        const [dx, dy] = [flat[n]![0] - cx, flat[n]![1] - cy];
        hold(n, fx + dx * c - dy * s, fy + dx * s + dy * c, foot.lift);
      }
    });
    if (plan.trunk) {
      flat.forEach(([x, y], n) => {
        if (Math.hypot(x, y) < 0.55 + h) hold(n, x * 0.85, y * 0.85, 0);
      });
    }
  }

  /** A mat rolled into a tube, with its laths running diagonally so that it can widen and narrow. */
  private rollUp(plan: TowerPlan, start: number[]) {
    const { around, tall, turn } = plan;
    /** Width of one diamond; two rows are as high as it is wide while the laths cross at right angles. */
    const width = LATH_SPACING * Math.SQRT2;
    const radius = (around * width) / (2 * Math.PI);
    this.around = around;
    this.seam = around * width;
    const places: { s: number; j: number; angle: number; t: number }[] = [];
    const index = new Map<number, number>();
    const key = (s: number, j: number) => j * 1000 + ((s + 4 * around) % (2 * around));
    for (let j = 0; j <= tall; j++) {
      for (let s = j % 2; s < 2 * around; s += 2) {
        const angle = (s / around) * Math.PI;
        const t = j / tall;
        // Feet keep some width, so that every one has crossings on the ground.
        const arch = plan.arch * Math.max(0, (Math.abs(Math.sin((plan.feet * (angle - turn)) / 2)) ** 0.8 - 0.55) / 0.45);
        const petal = plan.petal * (1 - Math.abs(Math.cos((plan.petals * (angle - turn)) / 2)) ** 1.2);
        if (t < arch || t > 1 - petal) continue;
        index.set(key(s, j), places.length);
        places.push({ s, j, angle, t });
      }
    }
    const at = (s: number, j: number) => index.get(key(s, j));
    const modulo = (value: number) => (value + 2 * around) % around;

    places.forEach(({ s, j, angle, t }, k) => {
      const next = [at(s + 1, j + 1), at(s - 1, j + 1)] as const;
      const previous = [at(s - 1, j - 1), at(s + 1, j - 1)] as const;
      const opposite = at(s, j + 2);
      this.neighbours.push([next[0], previous[0], next[1], previous[1]]);
      this.matOf.push(0);
      this.flat.push((s * width) / 2, (j * width) / 2);
      this.lattice.push(modulo((s + j) / 2), modulo((s - j) / 2));
      const wave = plan.rhythm.strength * 0.45 * Math.cos(t * Math.PI * plan.rhythm.waves);
      this.density.push(
        plan.rhythm.strength === 0 ? 0.6 : Math.max(OPENEST, Math.min(1, 0.75 - plan.rhythm.openness * 0.5 + wave))
      );
      if (next[0] !== undefined && next[1] !== undefined && opposite !== undefined) this.squares.push([k, next[0], opposite, next[1]]);
      for (const layer of [0, 1] as const) {
        if (next[layer] === undefined) continue;
        this.laths.push(k, next[layer]);
        this.layer.push(layer);
        if (previous[layer] !== undefined) this.bends.push(previous[layer], k, next[layer]);
      }
      const height = (j * width) / 2;
      start.push(Math.cos(angle) * radius, Math.sin(angle) * radius, this.ground(0, 0) + height);
      if (j > 1) return;
      const [x, y] = [Math.cos(angle) * radius * plan.base, Math.sin(angle) * radius * plan.base];
      this.held.set(k, [x, y, this.ground(x, y) + height * 0.8]);
      if (j === 0) this.feet.push(k);
    });

    const ring = (row: number, share: number, lean: number) => {
      const pull = new Map<number, [number, number]>();
      places.forEach(({ j, angle }, k) => {
        if (Math.abs(j - row) > 1 || this.held.has(k)) return;
        pull.set(k, [plan.lean[0] * lean + Math.cos(angle) * radius * share, plan.lean[1] * lean + Math.sin(angle) * radius * share]);
      });
      this.rings.push({ crossings: places.flatMap(({ j }, k) => (j === row ? [k] : [])), pull });
    };
    ring(Math.round(plan.waistAt * tall), plan.waist, 0.5);
    ring(Math.floor((1 - plan.petal) * tall) - 1, plan.top, 1);
  }

  /** Draws the crossings on each ring towards their place around it. */
  private tighten() {
    const P = this.position;
    for (const { pull } of this.rings) {
      pull.forEach(([x, y], k) => {
        const [dx, dy] = [x - P[3 * k]!, y - P[3 * k + 1]!];
        const share = Math.min(1, FASTEST_PUSH / (Math.hypot(dx, dy) || 1));
        P[3 * k]! += dx * share;
        P[3 * k + 1]! += dy * share;
      });
    }
  }

  /** Later mats lie on top of earlier ones: crossings that come too close, or are already below, are moved apart. */
  private separate() {
    const { position: P, normal, free, matOf } = this;
    if (matOf[matOf.length - 1] === 0) return;
    if (this.steps % 4 === 0) this.measure();
    const size = LATH_SPACING;
    const cell = (k: number, dx = 0, dy = 0) =>
      (Math.floor(P[3 * k]! / size) + dx + 512) * 1024 + Math.floor(P[3 * k + 1]! / size) + dy + 512;
    const cells = new Map<number, number[]>();
    for (let k = 0; k < free.length; k++) {
      const c = cell(k);
      const list = cells.get(c);
      if (list) list.push(k);
      else cells.set(c, [k]);
    }
    for (let a = 0; a < free.length; a++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const b of cells.get(cell(a, dx, dy)) ?? []) {
            if (matOf[b]! >= matOf[a]!) continue;
            const x = P[3 * a]! - P[3 * b]!;
            const y = P[3 * a + 1]! - P[3 * b + 1]!;
            const z = P[3 * a + 2]! - P[3 * b + 2]!;
            const up = normal[3 * b + 2]! < 0 ? -1 : 1;
            const above = up * (x * normal[3 * b]! + y * normal[3 * b + 1]! + z * normal[3 * b + 2]!);
            const aside = x * x + y * y + z * z - above * above;
            if (above > GAP || above < -1 || aside > 0.5 * size * size) continue;
            const share = free[a]! + free[b]!;
            if (share === 0) continue;
            const move = (Math.min(GAP - above, 0.1) / share) * up;
            for (let c = 0; c < 3; c++) {
              P[3 * a + c]! += move * normal[3 * b + c]! * free[a]!;
              P[3 * b + c]! -= move * normal[3 * b + c]! * free[b]!;
            }
          }
        }
      }
    }
  }

  /** How many pieces of lath of one mat pass through a square of another. */
  get crossings(): number {
    const { position: P, laths, squares, matOf } = this;
    let count = 0;
    for (let n = 0; n < laths.length; n += 2) {
      const [a, b] = [3 * laths[n]!, 3 * laths[n + 1]!];
      for (const [p, q, r, s] of squares) {
        if (matOf[p] === matOf[laths[n]!] || Math.hypot(P[a]! - P[3 * p]!, P[a + 1]! - P[3 * p + 1]!) > 3 * LATH_SPACING) continue;
        if (passesThrough(P, a, b, 3 * p, 3 * q, 3 * r) || passesThrough(P, a, b, 3 * p, 3 * r, 3 * s)) count++;
      }
    }
    return count;
  }

  /** Does nothing once the shell is finished, or its laths would lose their exact length again. */
  step() {
    if (this.steps >= STEPS) return;
    const { position: P, velocity: V, before: Q, free, laths, bends } = this;
    Q.set(P);
    for (let q = 0; q < P.length; q++) {
      V[q]! *= DAMPING;
      P[q]! += V[q]!;
    }
    for (const [k, target] of this.held) {
      for (let c = 0; c < 3; c++) {
        const q = 3 * k + c;
        P[q] = Q[q]! + Math.max(-FASTEST_PUSH, Math.min(FASTEST_PUSH, target[c]! - Q[q]!));
      }
    }
    this.separate();
    this.tighten();
    for (let round = 0; round < ROUNDS; round++) {
      for (let n = 0; n < bends.length; n += 3) {
        const a = bends[n]!;
        const b = bends[n + 1]!;
        const c = bends[n + 2]!;
        const fa = free[a]!;
        const fb = free[b]!;
        const fc = free[c]!;
        const share = fa * 0.25 + fb + fc * 0.25;
        if (share === 0) continue;
        for (let x = 0; x < 3; x++) {
          const move = (0.25 * ((P[3 * a + x]! + P[3 * c + x]!) / 2 - P[3 * b + x]!)) / share;
          P[3 * b + x]! += move * fb;
          P[3 * a + x]! -= move * fa * 0.5;
          P[3 * c + x]! -= move * fc * 0.5;
        }
      }
      for (let twice = 0; twice < 2; twice++) {
        for (let n = 0; n < laths.length; n += 2) {
          const a = laths[n]!;
          const b = laths[n + 1]!;
          const share = free[a]! + free[b]!;
          if (share === 0) continue;
          const p = 3 * a;
          const q = 3 * b;
          const x = P[q]! - P[p]!;
          const y = P[q + 1]! - P[p + 1]!;
          const z = P[q + 2]! - P[p + 2]!;
          const length = Math.sqrt(x * x + y * y + z * z) || 1e-6;
          const move = (length - LATH_SPACING) / length / share;
          const ma = move * free[a]!;
          const mb = move * free[b]!;
          P[p]! += x * ma;
          P[p + 1]! += y * ma;
          P[p + 2]! += z * ma;
          P[q]! -= x * mb;
          P[q + 1]! -= y * mb;
          P[q + 2]! -= z * mb;
        }
      }
      // Every few rounds is enough, and always last.
      for (let k = 0; k < free.length && round % 3 === 0; k++) {
        if (free[k]) P[3 * k + 2] = Math.max(P[3 * k + 2]!, this.ground(P[3 * k]!, P[3 * k + 1]!));
      }
    }
    this.speed = 0;
    for (let q = 0; q < P.length; q++) {
      V[q] = Math.max(-0.2, Math.min(0.2, P[q]! - Q[q]!));
      this.speed = Math.max(this.speed, Math.abs(V[q]!));
    }
    this.steps++;
    if (this.steps === STEPS) this.trueUp();
    this.followNeighbours();
  }

  /**
   * Gives every lath its exact length, letting the feet slide the last centimetres. Without this, laths next to a foot
   * stay stretched by a few percent and a cutting list would not fit the shell.
   */
  private trueUp() {
    const { position: P, laths } = this;
    for (let round = 0; round < TRUE_UP_ROUNDS; round++) {
      for (let n = 0; n < laths.length; n += 2) {
        const p = 3 * laths[n]!;
        const q = 3 * laths[n + 1]!;
        const x = P[q]! - P[p]!;
        const y = P[q + 1]! - P[p + 1]!;
        const z = P[q + 2]! - P[p + 2]!;
        const length = Math.sqrt(x * x + y * y + z * z) || 1e-6;
        const move = (length - LATH_SPACING) / length / 2;
        P[p]! += x * move;
        P[p + 1]! += y * move;
        P[p + 2]! += z * move;
        P[q]! -= x * move;
        P[q + 1]! -= y * move;
        P[q + 2]! -= z * move;
      }
      for (let k = 0; k < P.length; k += 3) P[k + 2] = Math.max(P[k + 2]!, this.ground(P[k]!, P[k + 1]!));
    }
  }

  /** Updates normals and bending for drawing. */
  measure() {
    const { position: P, normal, bend, bends, neighbours } = this;
    neighbours.forEach(([right, left, front, back], k) => {
      const across = [0, 1, 2].map((c) => P[3 * (right ?? k) + c]! - P[3 * (left ?? k) + c]!) as [number, number, number];
      const along = [0, 1, 2].map((c) => P[3 * (front ?? k) + c]! - P[3 * (back ?? k) + c]!) as [number, number, number];
      const n = [
        across[1] * along[2] - across[2] * along[1],
        across[2] * along[0] - across[0] * along[2],
        across[0] * along[1] - across[1] * along[0]
      ];
      const length = Math.hypot(...n) || 1;
      for (let c = 0; c < 3; c++) normal[3 * k + c] = n[c]! / length;
    });
    bend.fill(0);
    for (let n = 0; n < bends.length; n += 3) {
      const [a, b, c] = [bends[n]!, bends[n + 1]!, bends[n + 2]!];
      let [square, flat] = [0, 0];
      for (let x = 0; x < 3; x++) {
        const curve = (P[3 * a + x]! + P[3 * c + x]! - 2 * P[3 * b + x]!) / LATH_SPACING ** 2;
        square += curve * curve;
        flat += curve * normal[3 * b + x]!;
      }
      const sideways = Math.sqrt(Math.max(0, square - flat * flat));
      bend[b] = Math.max(bend[b]!, Math.abs(flat) * LATH_THICKNESS * 50, sideways * LATH_WIDTH * 50);
    }
  }

  /** Real height above the ground (m). */
  get height(): number {
    let top = 0;
    for (let k = 0; k < this.free.length; k++) {
      top = Math.max(top, this.position[3 * k + 2]! - this.ground(this.position[3 * k]!, this.position[3 * k + 1]!));
    }
    return top * this.size;
  }

  /** Largest change in lath length as a share, leaving out the worst two percent. */
  get lengthError(): number {
    const { position: P, laths, free } = this;
    const errors: number[] = [];
    for (let n = 0; n < laths.length; n += 2) {
      const [a, b] = [laths[n]!, laths[n + 1]!];
      if (!free[a] && !free[b]) continue;
      const length = Math.hypot(P[3 * a]! - P[3 * b]!, P[3 * a + 1]! - P[3 * b + 1]!, P[3 * a + 2]! - P[3 * b + 2]!);
      errors.push(Math.abs(length / LATH_SPACING - 1));
    }
    return errors.sort((a, b) => a - b)[Math.floor(errors.length * 0.98)] ?? 0;
  }

  /** Every mat stands on two feet or more, counting a trunk; there is no weight here that would show one floating. */
  private get stands(): boolean {
    const held = new Map<number, number>();
    for (const k of this.held.keys()) held.set(this.matOf[k]!, (held.get(this.matOf[k]!) ?? 0) + 1);
    return new Set(this.matOf).size === [...held.values()].filter((count) => count >= 4).length;
  }

  /** Smallest radius of a ring as a share of its largest; the least round one counts. */
  get roundness(): number {
    const P = this.position;
    return Math.min(
      1,
      ...this.rings.map(({ crossings }) => {
        const [x, y] = [0, 1].map((c) => crossings.reduce((sum, k) => sum + P[3 * k + c]!, 0) / crossings.length);
        const radii = crossings.map((k) => Math.hypot(P[3 * k]! - x!, P[3 * k + 1]! - y!));
        return Math.min(...radii) / Math.max(...radii);
      })
    );
  }

  /**
   * Raised, at rest, tall enough to stand under, with no lath stretched and no mat floating or passing
   * through another.
   */
  get works(): boolean {
    return this.lengthError < 0.04 && this.speed < 0.012 && this.height > 1.7 && this.stands && this.roundness > 0.75 && this.crossings === 0;
  }
}

/** A finished shell from the positions of an earlier simulation. */
export const settled = (shell: Shell, position: Float64Array): Mats => {
  const mats = new Mats(shell);
  mats.position.set(position);
  mats.steps = STEPS;
  mats.measure();
  return mats;
};

/** The finished shell. */
export const raise = (shell: Shell): Mats => {
  const mats = new Mats(shell);
  while (mats.steps < STEPS) mats.step();
  mats.measure();
  return mats;
};
