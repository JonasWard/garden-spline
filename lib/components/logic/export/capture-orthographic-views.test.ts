import { expect, test } from 'bun:test';
import { Box3, Vector3 } from 'three';

import { CONFIGURATOR_WORLD_MATRIX } from '../view/fit-camera-to-box';
import { CAPTURE_SIZE, createOrthographicViewCameras } from './capture-orthographic-views';

const { width, height } = CAPTURE_SIZE;

/** Pixel position of a local (Z-up) point in one view. */
const pixel = (box: Box3, view: 'top' | 'front' | 'left', point: Vector3) => {
  const p = point.clone().applyMatrix4(CONFIGURATOR_WORLD_MATRIX).project(createOrthographicViewCameras(box, width / height)[view]);
  return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height, depth: p.z };
};

for (const [w, d, h] of [[8, 4, 2], [2, 9, 3], [1, 1, 6]] as const) {
  test(`a ${w}×${d}×${h} box has one scale in all views and fits`, () => {
    const box = new Box3(new Vector3(-w / 2, 1, 0), new Vector3(w / 2, 1 + d, h));
    const spans = { top: [w, d], front: [w, h], left: [d, h] } as const;
    const scales: number[] = [];
    for (const view of ['top', 'front', 'left'] as const) {
      const a = pixel(box, view, box.min);
      const b = pixel(box, view, box.max);
      scales.push(Math.abs(a.x - b.x) / spans[view][0], Math.abs(a.y - b.y) / spans[view][1]);
      for (const p of [a, b]) {
        expect(p.x).toBeWithin(0, width);
        expect(p.y).toBeWithin(0, height);
        expect(Math.abs(p.depth)).toBeLessThan(1);
      }
    }
    for (const s of scales) expect(s).toBeCloseTo(scales[0]!, 6);
  });
}

test('left and right agree between Top and Front, and the back is up in Top', () => {
  const box = new Box3(new Vector3(-2, -2, 0), new Vector3(2, 2, 2));
  const right = new Vector3(2, 0, 0);
  expect(pixel(box, 'top', right).x).toBeCloseTo(pixel(box, 'front', right).x, 6);
  expect(pixel(box, 'top', right).x).toBeGreaterThan(width / 2);
  expect(pixel(box, 'top', new Vector3(0, 2, 0)).y).toBeLessThan(height / 2);
});
