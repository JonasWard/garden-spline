import { Vector2, Vector3 } from 'three';

import type { SurfaceSampler } from '../reference-surface/sample-surface';

/** UV distance between consecutive samples along one lifted axis segment. */
export const AXIS_BEAM_UV_SAMPLE_STEP = 0.05;

export type LiftedBeamSample = {
  position: Vector3;
  normal: Vector3;
};

/**
 * Lifts one axis segment in surface `(u,v)` space onto the reference surface.
 */
export function sampleLiftedAxisSegmentOnSurface(
  a: Vector2,
  b: Vector2,
  sampler: SurfaceSampler,
  positionScratch: Vector3,
  normalScratch: Vector3,
  sampleStep: number = AXIS_BEAM_UV_SAMPLE_STEP
): LiftedBeamSample[] {
  const dist = a.distanceTo(b);
  const count = Math.max(2, Math.ceil(dist / sampleStep) + 1);
  const samples: LiftedBeamSample[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    const uv = a.clone().lerp(b, t);
    sampler({ u: uv.x, v: uv.y }, positionScratch, normalScratch);
    samples.push({ position: positionScratch.clone(), normal: normalScratch.clone() });
  }
  return samples;
}

function axisTangent3d(samples: LiftedBeamSample[], i: number, out: Vector3): void {
  const n = samples.length;
  const P = samples[i]!.position;
  if (i === 0) out.subVectors(samples[1]!.position, P);
  else if (i === n - 1) out.subVectors(P, samples[n - 2]!.position);
  else out.subVectors(samples[i + 1]!.position, samples[i - 1]!.position);
  out.normalize();
}

/**
 * At sample `i`, sets `Tproj` and `B` so that `N` is the surface normal, `Tproj` is the axis tangent projected onto
 * the tangent plane, and `B = N × Tproj` (width in the tangent plane).
 */
export function beamCrossSectionFrame(
  samples: LiftedBeamSample[],
  i: number,
  T: Vector3,
  Tproj: Vector3,
  B: Vector3,
  fallback: Vector3
): void {
  const N = samples[i]!.normal;
  axisTangent3d(samples, i, T);

  const nt = T.dot(N);
  Tproj.copy(T).addScaledVector(N, -nt);
  if (Tproj.lengthSq() < 1e-14) {
    if (Math.abs(N.x) < 0.9) fallback.set(1, 0, 0);
    else fallback.set(0, 1, 0);
    Tproj.copy(fallback).addScaledVector(N, -fallback.dot(N));
    if (Tproj.lengthSq() < 1e-14) Tproj.set(0, 0, 1).addScaledVector(N, -N.z).normalize();
    else Tproj.normalize();
  } else {
    Tproj.normalize();
  }

  B.crossVectors(N, Tproj);
  if (B.lengthSq() < 1e-14) {
    if (Math.abs(N.z) < 0.9) B.set(0, 0, 1).cross(N).normalize();
    else B.set(1, 0, 0).cross(N).normalize();
  } else {
    B.normalize();
  }
}

/** Cross-section corners as (width, height) signs, in order around the beam seen from its end. */
const RING_OFFSETS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1]
] as const;

/** Outward direction of the side between corner `k` and `k + 1`, as (width, height) signs. */
const SIDE_NORMALS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0]
] as const;

export type BeamMeshData = { positions: number[]; normals: number[]; indices: number[] };

/**
 * Appends one closed rectangular beam along `samples`, facing outward.
 * Sides and ends have their own vertices, so edges stay crisp when shaded.
 */
export function appendBeamGeometry(
  samples: LiftedBeamSample[],
  halfWidth: number,
  halfHeight: number,
  { positions, normals, indices }: BeamMeshData,
  /** Displaces the beam along the surface normal (stack layers). */
  normalOffset = 0
): void {
  const count = samples.length;
  if (count < 2) return;

  const T = new Vector3();
  const fallback = new Vector3();
  const rings = samples.map(({ position, normal: N }, i) => {
    const along = new Vector3();
    const B = new Vector3();
    beamCrossSectionFrame(samples, i, T, along, B, fallback);
    const corners = RING_OFFSETS.map(([w, h]) =>
      position
        .clone()
        .addScaledVector(B, w * halfWidth)
        .addScaledVector(N, h * halfHeight + normalOffset)
    );
    return { corners, along, B, N };
  });

  const addVertex = (point: Vector3, normal: Vector3): number => {
    positions.push(point.x, point.y, point.z);
    normals.push(normal.x, normal.y, normal.z);
    return positions.length / 3 - 1;
  };

  SIDE_NORMALS.forEach(([w, h], k) => {
    rings.forEach(({ corners, B, N }, i) => {
      const normal = new Vector3().addScaledVector(B, w).addScaledVector(N, h);
      const v0 = addVertex(corners[k]!, normal);
      const v1 = addVertex(corners[(k + 1) % 4]!, normal);
      if (i < count - 1) indices.push(v0, v1, v1 + 2, v0, v1 + 2, v0 + 2);
    });
  });

  const start = rings[0]!;
  const end = rings[count - 1]!;
  const [s0, s1, s2, s3] = start.corners.map((c) => addVertex(c, start.along.clone().negate())) as [number, number, number, number];
  const [e0, e1, e2, e3] = end.corners.map((c) => addVertex(c, end.along)) as [number, number, number, number];
  indices.push(s0, s2, s1, s0, s3, s2, e0, e1, e2, e0, e2, e3);
}
