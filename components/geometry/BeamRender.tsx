'use client';

import type { FC } from 'react';
import type { BufferGeometry } from 'three';

/** Shaded beams; the geometry is built and disposed by the scene, which also measures it. */
export const BeamRender: FC<{ geometry: BufferGeometry }> = ({ geometry }) =>
  geometry.getAttribute('position') ? (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial color="#f3d5a3" metalness={0.08} roughness={0.5} opacity={0.92} transparent />
    </mesh>
  ) : null;
