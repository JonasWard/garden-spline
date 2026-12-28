import { expect, test } from 'bun:test';

import type { AxisType } from '../../types/axis';
import type { BeamType } from '../../types/beam';
import { buildAxisBeamBufferGeometry } from '../beam/renderer';
import { getDefaultControlPoints } from '../reference-surface/base-compute';
import { computeConfiguratorBoundaryBox } from './configurator-boundary-bounds';

const base = { n: 2, m: 2, dX: 1, dY: 1 };
const surface = { ...base, controlPoints: getDefaultControlPoints(base) };
const axis: AxisType = { type: 'tri', globalSize: 0.5 }; // three slots per stack layer

const boundsOf = (beam: BeamType, on = surface) =>
  computeConfiguratorBoundaryBox(on, buildAxisBeamBufferGeometry(axis, on, beam));

test('every slot of every stack layer is included, upward and downward', () => {
  const stack = { type: 'stack', width: 0.05, height: 0.1, count: 2 } as const;
  const up = boundsOf({ ...stack, up: true });
  expect(up.min.z).toBeCloseTo(-0.05, 5);
  expect(up.max.z).toBeCloseTo(0.55, 5);
  const down = boundsOf({ ...stack, up: false });
  expect(down.min.z).toBeCloseTo(-0.55, 5);
  expect(down.max.z).toBeCloseTo(0.05, 5);
});

test('a bulge between the grid lines is included', () => {
  const one = { n: 1, m: 1, dX: 2, dY: 2 };
  const controlPoints = getDefaultControlPoints(one);
  controlPoints[0]!.setZ(1);
  controlPoints[3]!.setZ(1); // saddle: opposite corners up
  const beams = buildAxisBeamBufferGeometry(axis, { ...one, controlPoints }, { type: 'inline', width: 0.05, height: 0.1 });
  beams.computeBoundingBox();
  const box = computeConfiguratorBoundaryBox({ ...one, controlPoints }, beams);
  expect(box.containsBox(beams.boundingBox!)).toBe(true);
});

test('without beams the grid lines are used', () => {
  expect(computeConfiguratorBoundaryBox(surface, null).max.x).toBeCloseTo(1, 6);
});
