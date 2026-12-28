import { clamp, clampInt } from '@/lib/grid-shell/utils';

export type NumericLimits = { min?: number; max?: number; isInteger?: boolean };

/** Parsed and limited value of a typed number, or `null` when the text is not a number. */
export const parseNumericInput = (raw: string, { min, max, isInteger = false }: NumericLimits = {}): number | null => {
  if (raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return (isInteger ? clampInt : clamp)(n, min ?? -Infinity, max ?? Infinity);
};
