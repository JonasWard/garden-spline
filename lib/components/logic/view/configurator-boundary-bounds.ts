import type { Box3, BufferGeometry } from 'three';

import { computeDividedFaceEdgesBoundingBox } from '../reference-surface/renderer';
import type { ReferenceSurface } from '../../types/reference-surface';

/** Everything drawn of the structure, in local Z-up space: the grid lines and the beams as built. */
export const computeConfiguratorBoundaryBox = (surface: ReferenceSurface, beams: BufferGeometry | null): Box3 => {
  const box = computeDividedFaceEdgesBoundingBox(surface);
  if (beams?.getAttribute('position')) {
    beams.computeBoundingBox();
    box.union(beams.boundingBox!);
  }
  return box;
};
