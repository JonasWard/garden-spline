'use client';

import { useLayoutEffect, useMemo, type FC } from 'react';
import * as THREE from 'three';

import { buildReferenceSurfaceMeshGeometry } from '@/lib/components/logic/reference-surface/renderer';
import type { ReferenceSurface } from '@/lib/components/types/reference-surface';

export type ReferenceGeometryProps = {
  referenceSurface: ReferenceSurface;
  showWireframe?: boolean;
};

/**
 * Shaded mesh of the reference surface from {@link buildReferenceSurfaceMeshGeometry}.
 */
export const ReferenceGeometry: FC<ReferenceGeometryProps> = ({
  referenceSurface,
  showWireframe = false
}) => {
  const geometry = useMemo(() => buildReferenceSurfaceMeshGeometry(referenceSurface), [referenceSurface]);

  useLayoutEffect(() => () => geometry.dispose(), [geometry]);

  const meshColor = useMemo(() => new THREE.Color('#646cff'), []);

  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial
        color={meshColor}
        metalness={0.12}
        roughness={0.55}
        opacity={0.45}
        transparent
        side={THREE.DoubleSide}
        wireframe={showWireframe}
      />
    </mesh>
  );
};
