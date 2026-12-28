import { expect, test } from 'bun:test';
import { Vector3 } from 'three';

import { get2DVisualisation } from '@/lib/components/logic/axis/renderer';
import { createReferenceSurfaceSampler } from '@/lib/components/logic/reference-surface/sample-surface';
import { decodeConfiguratorState, encodeConfiguratorState, resolveControlPoints } from './densing-state';
import links from './fixtures/version-3-links.json';

const PLACES = [[0, 0], [0.21, 0.37], [0.5, 0.5], [0.83, 0.12], [1, 1]] as const;

const expectClose = (actual: number[], expected: number[]) => {
  expect(actual.length).toBe(expected.length);
  actual.forEach((v, i) => expect(v).toBeCloseTo(expected[i]!, 5));
};

/** The recorded values come from the app as it was when version 3 links were current. */
links.forEach((recorded, i) => {
  test(`version 3 link ${i + 1} keeps its surface, laths and beam, also after saving again`, () => {
    const opened = decodeConfiguratorState(recorded.link);
    for (const state of [opened, decodeConfiguratorState(encodeConfiguratorState(opened))]) {
      const base = state.referenceSurfaceBase;
      expect(state.beam as object).toEqual(recorded.beam);
      expectClose([base.n, base.m, base.dX, base.dY], recorded.grid);

      const sampler = createReferenceSurfaceSampler({
        ...base,
        controlPoints: resolveControlPoints(base, state.controlPointDeltas)
      });
      const position = new Vector3();
      PLACES.forEach(([s, t], k) => {
        sampler({ u: s * base.n, v: t * base.m }, position, new Vector3());
        expectClose(position.toArray(), recorded.surface[k]!);
      });

      const lines = get2DVisualisation(state.axisType, base).map((line) => line.flatMap((p) => p.toArray()));
      expect(lines.length).toBe(recorded.lineCount);
      [lines[0]!, lines[lines.length >> 1]!, lines.at(-1)!].forEach((line, k) => expectClose(line, recorded.lines[k]!));
    }
  });
});
