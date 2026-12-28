import { describe, expect, test } from 'bun:test';

import { createDefaultConfiguratorState, decodeConfiguratorState, encodeConfiguratorState } from './densing-state';

describe('configurator link state', () => {
  test('default state survives a round trip', () => {
    const state = createDefaultConfiguratorState();
    expect(decodeConfiguratorState(encodeConfiguratorState(state))).toEqual(state);
  });
});
