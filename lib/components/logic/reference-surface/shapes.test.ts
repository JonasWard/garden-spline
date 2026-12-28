import { expect, test } from 'bun:test';

import { DEFAULT_SHAPES } from '../../types/shape';
import { getHeight } from './heights';
import { getShapeControlPoints } from './shapes';

const base = { n: 8, m: 4, dX: 1, dY: 1.5 };

test.each([
  ['flat', 0, 0, 0],
  ['arch', 3, 3, 0],
  ['dome', 3, 2, 2],
  ['saddle', 0, 0, 0], // twisted: every measured place is level with the average corner
  ['wave', 0, 0, 0] // two waves: ground in the middle and at the sides
] as const)('%s has the expected heights', (type, middle, ends, sides) => {
  const surface = { ...base, controlPoints: getShapeControlPoints(base, DEFAULT_SHAPES[type]) };
  expect(getHeight(surface, 'middle')).toBeCloseTo(middle, 6);
  expect(getHeight(surface, 'ends')).toBeCloseTo(ends, 6);
  expect(getHeight(surface, 'sides')).toBeCloseTo(sides, 6);
});
