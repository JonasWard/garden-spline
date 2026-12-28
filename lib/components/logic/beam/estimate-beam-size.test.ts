import { expect, test } from 'bun:test';

import { createDefaultConfiguratorState } from '@/components/ui/state-string/densing-state';
import { type AxisType, DEFAULT_AXIS_BASES } from '../../types/axis';
import type { BeamType } from '../../types/beam';
import { getDefaultControlPoints } from '../reference-surface/base-compute';
import { estimateBeamSections, isBeamDesignTooLarge } from './estimate-beam-size';
import { buildAxisBeamBufferGeometry } from './renderer';

const beam: BeamType = { type: 'stack', width: 0.05, height: 0.05, count: 2, up: true };

test('the estimate is close to what is built, for every pattern', () => {
  const base = { n: 6, m: 4, dX: 1.5, dY: 1 };
  const surface = { ...base, controlPoints: getDefaultControlPoints(base) };
  for (const defaults of Object.values(DEFAULT_AXIS_BASES)) {
    for (const fit of [null, { across: 14, along: null }, { across: 9, along: 30 }]) {
      const axis = { ...defaults, globalSize: 0.4, fit } as AxisType;
      // 8 vertices per cross-section, plus 8 for the ends of each beam
      const built = buildAxisBeamBufferGeometry(axis, surface, beam).getAttribute('position').count / 8;
      const ratio = estimateBeamSections(axis, base, beam) / built;
      expect(ratio).toBeGreaterThan(0.85);
      expect(ratio).toBeLessThan(1.15);
    }
  }
});

test('the default design is allowed and an extreme one is not', () => {
  const { axisType, referenceSurfaceBase } = createDefaultConfiguratorState();
  expect(isBeamDesignTooLarge(axisType, referenceSurfaceBase, beam)).toBe(false);
  expect(isBeamDesignTooLarge({ type: 'tri', globalSize: 0.01 }, { n: 12, m: 12, dX: 10, dY: 10 }, beam)).toBe(true);
});
