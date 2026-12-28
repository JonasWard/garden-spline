import { expect, test } from 'bun:test';

import { emptyControlPointDeltas, resizeControlPointDeltas } from './control-point-deltas';

const base = { n: 2, m: 2, dX: 1, dY: 1 };
const raised = { x: 0, y: 0, z: 1 };

test('changing only the spacing keeps every moved point', () => {
  const deltas = emptyControlPointDeltas(base);
  deltas[4] = raised;
  expect(resizeControlPointDeltas(base, { ...base, dX: 3 }, deltas)).toEqual(deltas);
});

test('changing the grid keeps points at the same column and row', () => {
  const deltas = emptyControlPointDeltas(base);
  deltas[4] = raised; // column 1, row 1
  deltas[8] = raised; // column 2, row 2

  const grown = resizeControlPointDeltas(base, { ...base, n: 3 }, deltas);
  expect(grown.length).toBe(12);
  expect(grown.flatMap((d, i) => (d ? [i] : []))).toEqual([5, 10]);

  const shrunk = resizeControlPointDeltas(base, { ...base, m: 1 }, deltas);
  expect(shrunk.length).toBe(6);
  expect(shrunk.flatMap((d, i) => (d ? [i] : []))).toEqual([4]);
});
