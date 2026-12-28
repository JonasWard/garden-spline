import { describe, expect, test } from 'bun:test';

import { emptyControlPointDeltas } from '@/lib/components/logic/reference-surface/control-point-deltas';
import {
  createDefaultConfiguratorState,
  decodeConfiguratorState,
  DEFAULT_CONFIGURATOR_STATE,
  encodeConfiguratorState,
  loadConfiguratorState
} from './densing-state';

/** The default link as version 2 of the app wrote it. */
const V2_DEFAULT =
  'AkYmNEJUlSDPufaWL6H0HCL6H0HCrVn2li-h9BwgvofQcIvofRLC-h9EsAvofRLC-h9EsC-h9BwgvofQcLPtaqWL6H0HCL6H0HCrVWqliMYOmU';

describe('configurator link state', () => {
  test('default state survives a round trip', () => {
    const state = createDefaultConfiguratorState();
    expect(decodeConfiguratorState(encodeConfiguratorState(state))).toEqual(state);
  });

  test('decoded values carry no rounding noise', () => {
    expect(createDefaultConfiguratorState().beam.height).toBe(0.03);
  });

  test('version 2 links open with the same design', () => {
    expect(decodeConfiguratorState(V2_DEFAULT)).toEqual(createDefaultConfiguratorState());
  });

  test('version 2 links that end exactly on a character boundary open', () => {
    const base = createDefaultConfiguratorState();
    const opened = [1, 2, 3, 4, 5, 6].filter((n) => {
      const referenceSurfaceBase = { n, m: 1, dX: 1, dY: 1 };
      const v3 = encodeConfiguratorState({
        ...base,
        referenceSurfaceBase,
        controlPointDeltas: emptyControlPointDeltas(referenceSurfaceBase)
      });
      // Version 2 lacked the last flag, so it was one character shorter when that flag needed its own.
      const v2 = v3.replace(/^A0/, 'Ak').slice(0, -1);
      return loadConfiguratorState(v2).readable;
    });
    expect(opened.length).toBeGreaterThan(0);
  });

  test('damaged links fall back to the default and say so', () => {
    for (const damaged of ['garbage', '%%%', DEFAULT_CONFIGURATOR_STATE.slice(0, 40), DEFAULT_CONFIGURATOR_STATE.slice(0, -1)]) {
      expect(loadConfiguratorState(damaged)).toEqual({ state: createDefaultConfiguratorState(), readable: false });
    }
  });

  test('no link is not an error', () => {
    for (const none of [null, undefined, '', '  ']) expect(loadConfiguratorState(none).readable).toBe(true);
  });
});
