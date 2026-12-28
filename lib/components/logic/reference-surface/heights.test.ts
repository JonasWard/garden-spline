import { expect, test } from 'bun:test';

import { createDefaultConfiguratorState, resolveControlPoints } from '@/components/ui/state-string/densing-state';
import { getDefaultControlPoints } from './base-compute';
import { getHeight, type HeightName, setHeight } from './heights';

const NAMES: HeightName[] = ['middle', 'ends', 'sides'];

test('each height can be set on its own, on a flat and on a sculpted surface', () => {
  const { referenceSurfaceBase, controlPointDeltas } = createDefaultConfiguratorState();
  const sculpted = { ...referenceSurfaceBase, controlPoints: resolveControlPoints(referenceSurfaceBase, controlPointDeltas) };
  for (const [n, m] of [[2, 2], [5, 4], [12, 9]] as const) {
    const base = { n, m, dX: 8 / n, dY: 6 / m };
    for (const surface of [sculpted, { ...base, controlPoints: getDefaultControlPoints(base) }]) {
      for (const name of NAMES) {
        const changed = { ...surface, controlPoints: setHeight(surface, name, 3) };
        for (const other of NAMES) {
          const expected = other === name ? 3 : getHeight(surface, other);
          expect(Math.abs(getHeight(changed, other) - expected)).toBeLessThan(other === name ? 1e-9 : 0.03);
        }
        [0, surface.n].forEach((k) => expect(changed.controlPoints[k]!.distanceTo(surface.controlPoints[k]!)).toBeLessThan(1e-9));
      }
    }
  }
});
