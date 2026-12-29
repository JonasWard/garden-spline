import { LATH_SPACING, type Mats } from './mat';

type Lab = readonly [number, number, number];

/** CIE Lab colours; everything between them is mixed in Lab too, so equal steps in bending look equally large. */
export const LAB = {
  flat: [94, 0, 2],
  saddle: [42, 8, -52],
  single: [82, -18, 66],
  dome: [47, 62, 44]
} as const satisfies Record<string, Lab>;

/** Curvature that gets the full colour: a radius of 1.25 m (1/m). */
export const FULL_BEND = 0.8;

const mix = (a: Lab, b: Lab, share: number): Lab => [0, 1, 2].map((c) => a[c]! + (b[c]! - a[c]!) * share) as unknown as Lab;

/** `degree` from 0 (flat) to 1; `type` from -1 (saddle) over 0 (single curved) to 1 (dome). The shader does the same. */
export const labOf = (degree: number, type: number): Lab => mix(LAB.flat, mix(LAB.single, type < 0 ? LAB.saddle : LAB.dome, Math.abs(type)), degree);

/**
 * Degree and type of bending of the surface at every crossing, two numbers each. The type is the smaller of the two
 * principal curvatures as a share of the larger, negative where they bend opposite ways.
 */
export const surfaceBending = ({ position: P, normal: N, neighbours, squares, size }: Mats): Float32Array => {
  const count = neighbours.length;
  /** Curvature along both lath directions and the twist between them. */
  const forms = [0, 1, 2].map(() => new Float64Array(count).fill(NaN)) as [Float64Array, Float64Array, Float64Array];
  const [first, second, twist] = forms;
  /** Part along the normal at `k` of a sum of crossings, as a second derivative. */
  const along = (k: number, parts: [number, number][]) =>
    parts.reduce((sum, [a, weight]) => sum + weight * [0, 1, 2].reduce((dot, c) => dot + P[3 * a + c]! * N[3 * k + c]!, 0), 0) / LATH_SPACING ** 2;

  neighbours.forEach(([right, left, front, back], k) => {
    if (right !== undefined && left !== undefined) first[k] = along(k, [[right, 1], [left, 1], [k, -2]]);
    if (front !== undefined && back !== undefined) second[k] = along(k, [[front, 1], [back, 1], [k, -2]]);
  });
  const around = new Uint8Array(count);
  for (const square of squares) {
    const [k, right, corner, front] = square;
    for (const at of square) twist[at] = (around[at]!++ ? twist[at]! : 0) + along(at, [[k, 1], [right, -1], [corner, 1], [front, -1]]);
  }
  twist.forEach((sum, k) => (twist[k] = sum / around[k]!));

  // Averaging with the neighbours gives crossings on an edge a value and evens out single kinks.
  const [L, N2, M] = forms.map((form) =>
    form.map((own, k) => {
      const known = [own, own, ...neighbours[k]!.map((n) => (n === undefined ? NaN : form[n]!))].filter((value) => !Number.isNaN(value));
      return known.reduce((sum, value) => sum + value, 0) / (known.length || 1);
    })
  ) as [Float64Array, Float64Array, Float64Array];

  const result = new Float32Array(2 * count);
  neighbours.forEach(([right = NaN, left = NaN, front = NaN, back = NaN], k) => {
    const direction = (to: number, from: number) => {
      const [a, b] = [Number.isNaN(to) ? k : to, Number.isNaN(from) ? k : from];
      const d = [0, 1, 2].map((c) => P[3 * a + c]! - P[3 * b + c]!);
      const length = Math.hypot(...d) || 1;
      return d.map((value) => value / length);
    };
    const [u, v] = [direction(right, left), direction(front, back)];
    /** Cosine of the angle between the laths: they rarely cross squarely once the shell is raised. */
    const F = Math.max(-0.95, Math.min(0.95, u.reduce((sum, value, c) => sum + value * v[c]!, 0)));
    const area = 1 - F * F;
    const mean = (L[k]! + N2[k]! - 2 * F * M[k]!) / (2 * area);
    const gauss = (L[k]! * N2[k]! - M[k]! ** 2) / area;
    const spread = Math.sqrt(Math.max(0, mean * mean - gauss));
    const [strong, weak] = mean < 0 ? [mean - spread, mean + spread] : [mean + spread, mean - spread];
    result[2 * k] = Math.min(1, Math.abs(strong) / size / FULL_BEND);
    result[2 * k + 1] = strong === 0 ? 0 : Math.max(-1, Math.min(1, weak / strong));
  });
  return result;
};

const vec3 = (lab: Lab) => `vec3(${lab.map((value) => value.toFixed(1)).join(', ')})`;

/** Mixes in Lab for every pixel. White point D50, as in CSS, so the legend has the same colours. */
export const LAB_SHADER = `
vec3 labToLinear(vec3 lab) {
  float y = (lab.x + 16.0) / 116.0;
  vec3 f = vec3(y + lab.y / 500.0, y, y - lab.z / 200.0);
  vec3 xyz = mix((116.0 * f - 16.0) / 903.3, f * f * f, step(0.2068966, f)) * vec3(0.9642956, 1.0, 0.8251046);
  return clamp(mat3(3.1341359, -0.9787684, 0.0719453, -1.6172206, 1.9161415, -0.2289914, -0.4906986, 0.0334540, 1.4052427) * xyz, 0.0, 1.0);
}
vec3 bendingColour(vec2 bending) {
  vec3 kind = mix(${vec3(LAB.single)}, bending.y < 0.0 ? ${vec3(LAB.saddle)} : ${vec3(LAB.dome)}, abs(bending.y));
  return labToLinear(mix(${vec3(LAB.flat)}, kind, bending.x));
}`;
