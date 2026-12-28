import { Vector3 } from 'three';

import type { ReferenceSurfaceBase } from '../../types/reference-surface';
import type { ShapeType } from '../../types/shape';
import { getDefaultControlPoints } from './base-compute';
import { fitControlPoints } from './fit-surface';
import { createReferenceSurfaceSampler } from './sample-surface';

/** Position on the surface, both from 0 to 1. */
type Place = readonly [s: number, t: number];

/**
 * One part of a shape's height. Parts are added up, each scaled so that the finished surface reaches `height` at the
 * highest of `measuredAt`. A later part must be zero where an earlier one is measured.
 */
type HeightPart = {
  profile: (s: number, t: number) => number;
  measuredAt: Place[];
  height: number;
};

/** 0 at both ends and 1 in the middle. */
const bow = (t: number): number => 4 * t * (1 - t);

const getHeightParts = (shape: ShapeType): HeightPart[] => {
  switch (shape.type) {
    case 'flat':
      return [];
    case 'arch': {
      const opening = Math.min(shape.opening, shape.height);
      return [
        { profile: (s) => Math.sin(Math.PI * s), measuredAt: [[0.5, 0]], height: opening },
        { profile: (s, t) => Math.sin(Math.PI * s) * bow(t), measuredAt: [[0.5, 0.5]], height: shape.height }
      ];
    }
    case 'dome': {
      const opening = Math.min(shape.opening, shape.height);
      return [
        { profile: (s) => bow(s), measuredAt: [[0.5, 0]], height: opening },
        { profile: (_, t) => bow(t), measuredAt: [[0, 0.5]], height: opening },
        { profile: (s, t) => bow(s) * bow(t), measuredAt: [[0.5, 0.5]], height: shape.height }
      ];
    }
    case 'saddle':
      return [{ profile: (s, t) => s + t - 2 * s * t, measuredAt: [[1, 0]], height: shape.height }];
    case 'wave':
      return [
        {
          profile: (s) => (1 - Math.cos(2 * Math.PI * shape.count * s)) / 2,
          measuredAt: Array.from({ length: 121 }, (_, i): Place => [i / 120, 0]),
          height: shape.height
        }
      ];
  }
};

/** Control points of the untouched shape: the fitted surface has the requested size and heights. */
export const getShapeControlPoints = (base: ReferenceSurfaceBase, shape: ShapeType): Vector3[] => {
  const targets = getDefaultControlPoints(base);
  const parts = getHeightParts(shape);
  if (parts.length === 0) return targets;

  const { n, m } = base;
  const placeOf = (k: number): Place => [(k % (n + 1)) / n, Math.floor(k / (n + 1)) / m];
  if (shape.type === 'arch') {
    // Half an ellipse across, so the vault rises upright from the ground and laths stay evenly spaced.
    targets.forEach((p, k) => p.setX(-Math.cos(Math.PI * placeOf(k)[0]) * n * base.dX * 0.5));
  }
  const points = fitControlPoints(base, targets);

  const position = new Vector3();
  const normal = new Vector3();
  const highest = (controlPoints: Vector3[], places: Place[]): number => {
    const sampler = createReferenceSurfaceSampler({ ...base, controlPoints });
    return Math.max(
      ...places.map(([s, t]) => {
        sampler({ u: s * n, v: t * m }, position, normal);
        return position.z;
      })
    );
  };

  for (const { profile, measuredAt, height } of parts) {
    const part = fitControlPoints(base, targets.map((_, k) => new Vector3(0, 0, profile(...placeOf(k)))));
    const reached = highest(part, measuredAt);
    // Too few divisions to show this part at all
    if (reached < 1e-6) continue;
    const scale = (height - highest(points, measuredAt)) / reached;
    points.forEach((p, k) => p.addScaledVector(part[k]!, scale));
  }
  return points;
};
