import { Vector3 } from 'three';

import type { ReferenceSurfaceBase } from '../../types/reference-surface';
import type { ShapeType } from '../../types/shape';
import { getDefaultControlPoints } from './base-compute';
import { fitControlPoints } from './fit-surface';

/** 0 at both ends and 1 in the middle. */
const bow = (t: number): number => 4 * t * (1 - t);

/** Height at a place on the surface, `s` across and `t` along, both from 0 to 1. */
const heightAt = (shape: ShapeType, s: number, t: number): number => {
  switch (shape.type) {
    case 'flat':
      return 0;
    case 'arch':
      return Math.sin(Math.PI * s) * (shape.opening + (shape.height - shape.opening) * bow(t));
    case 'dome':
      return shape.opening * (bow(s) + bow(t)) + (shape.height - 2 * shape.opening) * bow(s) * bow(t);
    case 'saddle':
      return shape.height * (s + t - 2 * s * t);
    case 'wave':
      return (shape.height * (1 - Math.cos(2 * Math.PI * shape.count * s))) / 2;
  }
};

/** Control points of the untouched shape. Heights are exact where grid lines meet, and close to it in between. */
export const getShapeControlPoints = (base: ReferenceSurfaceBase, shape: ShapeType): Vector3[] => {
  const points = getDefaultControlPoints(base);
  if (shape.type === 'flat') return points;
  points.forEach((p, k) => {
    const s = (k % (base.n + 1)) / base.n;
    p.z = heightAt(shape, s, Math.floor(k / (base.n + 1)) / base.m);
    // Half an ellipse, so an arch rises upright from the ground.
    if (shape.type === 'arch') p.x = (-Math.cos(Math.PI * s) * base.n * base.dX) / 2;
  });
  return fitControlPoints(base, points);
};
