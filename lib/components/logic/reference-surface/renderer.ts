import { Box3, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

import type { ReferenceSurface } from '../../types/reference-surface';
import { createReferenceSurfaceSampler } from './sample-surface';

/** Straight pieces drawn per grid span, for both the surface mesh and the grid lines on it. */
const SEGMENTS_PER_SPAN = 16;

/** Shaded mesh of the reference surface. Caller must {@link BufferGeometry.dispose} when done. */
export const buildReferenceSurfaceMeshGeometry = (surface: ReferenceSurface): BufferGeometry => {
  const sampler = createReferenceSurfaceSampler(surface);
  const columns = surface.n * SEGMENTS_PER_SPAN + 1;
  const rows = surface.m * SEGMENTS_PER_SPAN + 1;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const position = new Vector3();
  const normal = new Vector3();

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      sampler({ u: i / SEGMENTS_PER_SPAN, v: j / SEGMENTS_PER_SPAN }, position, normal);
      positions.push(position.x, position.y, position.z);
      normals.push(normal.x, normal.y, normal.z);
      if (i === 0 || j === 0) continue;
      const d = j * columns + i;
      const [a, b, c] = [d - columns - 1, d - columns, d - 1];
      indices.push(a, b, d, a, d, c);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
};

/** Line segments (six numbers each) along every grid line of the control layout, lying on the surface. */
const gridLineSegments = (surface: ReferenceSurface): number[] => {
  const sampler = createReferenceSurfaceSampler(surface);
  const positions: number[] = [];
  const position = new Vector3();
  const normal = new Vector3();

  const addLine = (spans: number, uvAt: (t: number) => { u: number; v: number }) => {
    const steps = spans * SEGMENTS_PER_SPAN;
    for (let s = 0; s <= steps; s++) {
      sampler(uvAt(s / SEGMENTS_PER_SPAN), position, normal);
      positions.push(position.x, position.y, position.z);
      if (s > 0 && s < steps) positions.push(position.x, position.y, position.z);
    }
  };
  for (let v = 0; v <= surface.m; v++) addLine(surface.n, (u) => ({ u, v }));
  for (let u = 0; u <= surface.n; u++) addLine(surface.m, (v) => ({ u, v }));
  return positions;
};

/** Grid lines on the surface. Caller must {@link BufferGeometry.dispose} when done. */
export const buildDividedFaceEdgeGeometries = (surface: ReferenceSurface): BufferGeometry =>
  new BufferGeometry().setAttribute('position', new Float32BufferAttribute(gridLineSegments(surface), 3));

/** Bounds of the grid lines drawn on the surface. */
export const computeDividedFaceEdgesBoundingBox = (surface: ReferenceSurface): Box3 =>
  new Box3().setFromArray(gridLineSegments(surface));
