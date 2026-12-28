import { expect, test } from 'bun:test';

import { parseNumericInput } from './numeric-value';

test('empty and invalid text is rejected instead of becoming the minimum', () => {
  for (const raw of ['', '  ', '-', 'abc']) expect(parseNumericInput(raw, { min: 0.01, max: 5 })).toBeNull();
});

test('values are limited and rounded', () => {
  expect(parseNumericInput('99', { min: 1, max: 12, isInteger: true })).toBe(12);
  expect(parseNumericInput('2.6', { min: 1, max: 12, isInteger: true })).toBe(3);
  expect(parseNumericInput('0', { min: 0.01 })).toBe(0.01);
  expect(parseNumericInput('7.504', { decimals: 2 })).toBe(7.5);
  expect(parseNumericInput('-3.5')).toBe(-3.5);
});
