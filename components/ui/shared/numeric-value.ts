import { clamp, clampInt } from '@/lib/grid-shell/utils';

export type NumericLimits = { min?: number; max?: number; isInteger?: boolean; decimals?: number };

/** Parsed and limited value of a typed number, or `null` when the text is not a number. */
export const parseNumericInput = (raw: string, { min, max, isInteger = false, decimals }: NumericLimits = {}): number | null => {
  if (raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const rounded = decimals === undefined ? n : Number(n.toFixed(decimals));
  return (isInteger ? clampInt : clamp)(rounded, min ?? -Infinity, max ?? Infinity);
};
