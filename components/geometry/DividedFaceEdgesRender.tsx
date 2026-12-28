'use client';

import { useLayoutEffect, useMemo, type FC } from 'react';

import { buildDividedFaceEdgeGeometries } from '@/lib/components/logic/reference-surface/renderer';
import type { ReferenceSurface } from '@/lib/components/types/reference-surface';

export type DividedFaceEdgesRenderProps = {
  referenceSurface: ReferenceSurface;
};

/**
 * Grid lines of the control layout, drawn on the reference surface.
 */
export const DividedFaceEdgesRender: FC<DividedFaceEdgesRenderProps> = ({ referenceSurface }) => {
  const geometry = useMemo(() => buildDividedFaceEdgeGeometries(referenceSurface), [referenceSurface]);

  useLayoutEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <lineSegments geometry={geometry} renderOrder={2}>
      <lineBasicMaterial color="#f3d5a3" transparent opacity={0.95} depthTest depthWrite={false} />
    </lineSegments>
  );
};
