/** Form the surface starts from; moved control points come on top. Heights are measured on the surface (m). */
export type ShapeType =
  | { type: 'flat' }
  /** Vault along the depth; the opening is its height at both ends. */
  | { type: 'arch'; height: number; opening: number }
  /** Stands on its four corners; the opening is the height in the middle of each side. */
  | { type: 'dome'; height: number; opening: number }
  /** Two opposite corners up, the other two on the ground. */
  | { type: 'saddle'; height: number }
  | { type: 'wave'; height: number; count: number };

export const FLAT_SHAPE: ShapeType = { type: 'flat' };

export const SHAPE_HEIGHT_MIN_MAX = { min: 0.1, max: 30 };
export const SHAPE_OPENING_MIN_MAX = { min: 0, max: 30 };
export const WAVE_COUNT_MIN_MAX = { min: 1, max: 3 };

export const DEFAULT_SHAPES: { [K in ShapeType['type']]: Extract<ShapeType, { type: K }> } = {
  flat: { type: 'flat' },
  arch: { type: 'arch', height: 3, opening: 3 },
  dome: { type: 'dome', height: 3, opening: 2 },
  saddle: { type: 'saddle', height: 3 },
  wave: { type: 'wave', height: 1, count: 2 }
};

/** Fewest divisions that can still describe the shape. */
export const getMinimumDivisions = (shape: ShapeType): { n: number; m: number } => {
  switch (shape.type) {
    case 'arch':
      return { n: 4, m: 2 };
    case 'dome':
      return { n: 4, m: 4 };
    case 'wave':
      return { n: 4 * shape.count, m: 1 };
    default:
      return { n: 1, m: 1 };
  }
};
