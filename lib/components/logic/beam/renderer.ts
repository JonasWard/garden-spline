import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

import { getAxisStackGroups, getStackBeamNormalOffset } from '../axis/stack-group';
import { patternUvToSurfaceGridUv } from '../axis/renderer';
import { createReferenceSurfaceSampler } from '../reference-surface/sample-surface';
import type { AxisType } from '../../types/axis';
import type { BeamType } from '../../types/beam';
import type { ReferenceSurface } from '../../types/reference-surface';
import { appendBeamGeometry, type BeamMeshData, sampleLiftedAxisSegmentOnSurface } from './generate-axis-beam-geometry';

/**
 * Extruded rectangular beam along lifted grid axes: cross-section spanned by **surface normal** `N` (height) and
 * `B = N × T` where `T` is the axis tangent in 3D projected onto the tangent plane (orthogonal to `N`).
 */
export function buildAxisBeamBufferGeometry(
  axis: AxisType,
  referenceSurface: ReferenceSurface,
  beam: BeamType
): BufferGeometry {
  const sampler = createReferenceSurfaceSampler(referenceSurface);
  const position = new Vector3();
  const normal = new Vector3();
  const mesh: BeamMeshData = { positions: [], normals: [], indices: [] };

  for (const { lines, orderInStack } of getAxisStackGroups(axis, referenceSurface)) {
    const offsets =
      beam.type === 'inline'
        ? [0]
        : Array.from({ length: beam.count }, (_, layer) =>
            getStackBeamNormalOffset(axis, layer, orderInStack, beam.height, beam.up)
          );
    for (const [start, end] of lines) {
      const samples = sampleLiftedAxisSegmentOnSurface(
        patternUvToSurfaceGridUv(start, referenceSurface),
        patternUvToSurfaceGridUv(end, referenceSurface),
        sampler,
        position,
        normal
      );
      for (const offset of offsets) {
        appendBeamGeometry(samples, beam.width * 0.5, beam.height * 0.5, mesh, offset);
      }
    }
  }

  const geometry = new BufferGeometry();
  if (mesh.positions.length === 0) return geometry;
  geometry.setAttribute('position', new Float32BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(mesh.normals, 3));
  geometry.setIndex(mesh.indices);
  return geometry;
}
