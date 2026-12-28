import { describe, expect, test } from 'bun:test';

import { emptyControlPointDeltas } from '@/lib/components/logic/reference-surface/control-point-deltas';
import { DEFAULT_SHAPES, type ShapeType } from '@/lib/components/types/shape';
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

/** Written by version 3 of the app and cut to version 2, for the first grid width that fills its last character. */
const V2_ON_BOUNDARY = 'AkYmMgGMYwQAjGDpl';
const V2_ON_BOUNDARY_COLUMNS = 3;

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
    // A narrow grid with untouched points; version 3 needed one more character for its extra flag.
    const base = createDefaultConfiguratorState();
    expect(loadConfiguratorState(V2_ON_BOUNDARY)).toEqual({
      readable: true,
      state: {
        ...base,
        referenceSurfaceBase: { n: V2_ON_BOUNDARY_COLUMNS, m: 1, dX: 1, dY: 1 },
        controlPointDeltas: emptyControlPointDeltas({ n: V2_ON_BOUNDARY_COLUMNS, m: 1, dX: 1, dY: 1 })
      }
    });
  });

  test('a fitted pattern and an overall size that does not divide evenly are kept', () => {
    const base = createDefaultConfiguratorState();
    for (const fit of [{ across: 12, along: null }, { across: 200, along: 1 }]) {
      const referenceSurfaceBase = { n: 7, m: 3, dX: 10 / 7, dY: 4.01 / 3 };
      const state = {
        ...base,
        axisType: { ...base.axisType, fit },
        referenceSurfaceBase,
        controlPointDeltas: emptyControlPointDeltas(referenceSurfaceBase)
      };
      expect(decodeConfiguratorState(encodeConfiguratorState(state))).toEqual(state);
    }
  });

  test('version 5 links, as first published, open unchanged', () => {
    const state = decodeConfiguratorState('BYxwgaB9AfOhNgrxoGAJ2zJkAAACMYOmV');
    expect(state.shape).toEqual({ type: 'dome', height: 3.2, opening: 1.75 });
    expect(state.axisType).toEqual({ type: 'hex', globalSize: 1, fit: { across: 9, along: null } });
    expect(state.referenceSurfaceBase).toEqual({ n: 4, m: 5, dX: 10.01 / 4, dY: 2 });
    expect(state.controlPointDeltas.flatMap((d, i) => (d ? [[i, d]] : []))).toEqual([[5, { x: 0.5, y: -1, z: 12.25 }]]);
  });

  test('every shape is kept', () => {
    const base = createDefaultConfiguratorState();
    const shapes: ShapeType[] = [...Object.values(DEFAULT_SHAPES), { type: 'dome', height: 30, opening: 0 }];
    for (const shape of shapes) expect(decodeConfiguratorState(encodeConfiguratorState({ ...base, shape }))).toEqual({ ...base, shape });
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
