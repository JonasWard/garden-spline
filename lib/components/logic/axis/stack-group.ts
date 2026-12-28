import type { AxisLine, AxisStackGroup, AxisType } from '../../types/axis';
import type { ReferenceSurfaceBase } from '../../types/reference-surface';
import { STACK_BEAM_ORDER } from './base-compute';
import { getPatternLayout } from './pattern-layout';
import { populateUVBox } from './populate-uv-box';

/** Number of normal-offset slots within one stack layer (max order + 1). */
export function getSlotsPerStackLayer(axis: AxisType): number {
  const order = STACK_BEAM_ORDER[axis.type];
  return Math.max(0, ...order) + 1;
}

/** Normal offset for one beam: stack type × layer stride + in-stack slot × beam height (sign from `up`). */
export function getStackBeamNormalOffset(
  axis: AxisType,
  stackType: number,
  orderInStack: number,
  beamHeight: number,
  up: boolean
): number {
  const offset = stackType * getSlotsPerStackLayer(axis) * beamHeight + orderInStack * beamHeight;
  return up ? offset : -offset;
}

/** Lines of every base axis ray on the flat surface (m), each tagged with its in-stack slot. */
export function getAxisStackGroups(axis: AxisType, referenceSurface: ReferenceSurfaceBase): AxisStackGroup[] {
  const { rays, area, scale, edgeRule } = getPatternLayout(axis, referenceSurface);
  const order = STACK_BEAM_ORDER[axis.type];
  return rays.map((ray, rayIndex) => ({
    orderInStack: order[rayIndex]!,
    lines: populateUVBox(ray, area, edgeRule).map(([start, end]): AxisLine => [start.multiply(scale), end.multiply(scale)])
  }));
}

/** Populated segments grouped by in-stack slot (for 2D preview / slot-wise styling). */
export function get2DVisualisationByOrderSlot(
  axis: AxisType,
  referenceSurface: ReferenceSurfaceBase
): AxisStackGroup['lines'][] {
  const groups = getAxisStackGroups(axis, referenceSurface);
  const slots = getSlotsPerStackLayer(axis);
  const bySlot: AxisStackGroup['lines'][] = Array.from({ length: slots }, () => []);
  for (const { orderInStack, lines } of groups) {
    bySlot[orderInStack]!.push(...lines);
  }
  return bySlot;
}
