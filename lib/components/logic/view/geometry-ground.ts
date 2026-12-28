import type { Box3 } from 'three';

export type GeometryGroundLayout = {
  /** Lowest point of the structure in local space (Z-up). */
  zBottom: number;
};

export const geometryGroundLayoutFromBox = (box: Box3): GeometryGroundLayout => ({ zBottom: box.min.z });
