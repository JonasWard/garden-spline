import { type MatPlan, readMat, type Shell } from './genes';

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
const GAP = 0.12;

/** Height of the ground for each garden. */
export const groundHeight = (garden: number, x: number, y: number): number => {
  if (garden === 1) return 2.2 * Math.tanh((x + 0.4 * y) / 9);
  if (garden === 2) return 2.6 * (1 - Math.exp(-(x * x + y * y) / 90)) - 1.2;
  return 0;
};

const outlineRadius = (plan: MatPlan, angle: number): number => {
  const lobe = Math.abs(Math.cos((plan.feet.length * (angle - plan.turn)) / 2));
  return plan.size * (1 - plan.lobes + plan.lobes * lobe ** plan.sharpness);
};

/**
 * Flat cut mats that bend up when their feet are pushed in. Laths keep their length and turn freely where they cross;
 * the only force is their resistance to bending. Always the same number of equal steps, so a shell is repeatable.
 */
export class Mats {
  readonly garden: number;
  /** x, y, z of every crossing. */
  readonly position: Float64Array;
  /** Pairs of crossings joined by a piece of lath. */
  readonly laths: number[] = [];
  readonly normal: Float32Array;
  /** Stretch at the lath surface in percent, at every crossing. */
  readonly bend: Float32Array;
  /** Crossings held on a pole or on the ground. */
  readonly feet: number[] = [];
  readonly matOf: number[] = [];
  steps = 0;

  private readonly bends: number[] = [];
  private readonly neighbours: (readonly (number | undefined)[])[] = [];
  private readonly held = new Map<number, [number, number, number]>();
  private readonly free: Uint8Array;
  private readonly velocity: Float64Array;
  private readonly before: Float64Array;
  private speed = 0;

  constructor(shell: Shell) {
    this.garden = shell.garden;
    const start: number[] = [];
    shell.mats.forEach((row, m) => this.layOut(readMat(row, shell.mats.length), m, start));
    this.position = Float64Array.from(start);
    this.velocity = new Float64Array(start.length);
    this.before = new Float64Array(start.length);
    this.normal = new Float32Array(start.length);
    this.bend = new Float32Array(start.length / 3);
    this.free = new Uint8Array(start.length / 3).fill(1);
    for (const k of this.held.keys()) this.free[k] = 0;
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
        const [u, v] = [x / plan.length, y * plan.length];
        if (Math.hypot(u, v) > outlineRadius(plan, Math.atan2(v, u))) continue;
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
      for (const [next, previous] of [[around[0], around[1]], [around[2], around[3]]] as const) {
        if (next === undefined) continue;
        this.laths.push(k, next);
        if (previous !== undefined) this.bends.push(previous, k, next);
      }
      // A slight dome, so that every mat knows which way is up; later mats start on top.
      const edge = Math.hypot(x / plan.length, y * plan.length) / plan.size;
      const [px, py] = [x + plan.x, y + plan.y];
      const height = plan.trunk ? 0.5 * edge * edge : 0.5 * (1 - edge * edge);
      start.push(px, py, groundHeight(this.garden, px, py) + 0.1 + height + mat * 0.3);
    });

    const hold = (n: number, x: number, y: number, lift: number) => {
      const [px, py] = [x + plan.x, y + plan.y];
      this.held.set(first + n, [px, py, groundHeight(this.garden, px, py) + lift]);
    };
    plan.feet.forEach((foot, f) => {
      if (!foot) return;
      const angle = plan.turn + (f * 2 * Math.PI) / plan.feet.length;
      const [tx, ty] = [Math.cos(angle) * plan.size * plan.length, (Math.sin(angle) * plan.size) / plan.length];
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

  step() {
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
        if (free[k]) P[3 * k + 2] = Math.max(P[3 * k + 2]!, groundHeight(this.garden, P[3 * k]!, P[3 * k + 1]!));
      }
    }
    this.speed = 0;
    for (let q = 0; q < P.length; q++) {
      V[q] = Math.max(-0.2, Math.min(0.2, P[q]! - Q[q]!));
      this.speed = Math.max(this.speed, Math.abs(V[q]!));
    }
    this.steps++;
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

  get height(): number {
    let top = 0;
    for (let k = 0; k < this.free.length; k++) {
      top = Math.max(top, this.position[3 * k + 2]! - groundHeight(this.garden, this.position[3 * k]!, this.position[3 * k + 1]!));
    }
    return top;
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

  /** Raised, at rest, tall enough to stand under, and without stretching any laths. */
  get works(): boolean {
    return this.lengthError < 0.04 && this.speed < 0.012 && this.height > 1.7;
  }
}

/** The finished shell. */
export const raise = (shell: Shell): Mats => {
  const mats = new Mats(shell);
  while (mats.steps < STEPS) mats.step();
  mats.measure();
  return mats;
};
