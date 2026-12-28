import { expect, test } from 'bun:test';

import { DEFAULT_SHAPES } from '../../types/shape';
import { getGuides } from './guides';
import { getShapeControlPoints } from './shapes';

const base = { n: 8, m: 4, dX: 1, dY: 1.5 };

/** Heights at the guides, row by row: left edge, crown, right edge. */
test.each([
  ['flat', [0, 0, 0, 0, 0, 0, 0, 0, 0]],
  ['arch', [0, 3, 0, 0, 3, 0, 0, 3, 0]],
  ['dome', [0, 2, 0, 2, 3, 2, 0, 2, 0]],
  ['saddle', [0, 1.5, 3, 1.5, 1.5, 1.5, 3, 1.5, 0]],
  ['wave', [0, 0, 0, 0, 0, 0, 0, 0, 0]] // two waves: on the ground at the edges and in the middle
] as const)('%s has the expected heights', (type, heights) => {
  const guides = getGuides({ ...base, controlPoints: getShapeControlPoints(base, DEFAULT_SHAPES[type]) });
  guides.forEach((guide, k) => expect(guide.z).toBeCloseTo(heights[k]!, 6));
});
