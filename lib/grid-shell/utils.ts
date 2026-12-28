export function clampInt(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(v)));
}

export function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}
