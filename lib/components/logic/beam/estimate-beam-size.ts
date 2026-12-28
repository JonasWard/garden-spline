import type { AxisType } from '../../types/axis';
import type { BeamType } from '../../types/beam';
import type { ReferenceSurfaceBase } from '../../types/reference-surface';
import { getBaseAxisRays } from '../axis/base-compute';
import { AXIS_BEAM_UV_SAMPLE_STEP } from './generate-axis-beam-geometry';

/** Largest number of cross-sections that is still built: about a second of work on a laptop. */
export const MAX_BEAM_SECTIONS = 400_000;

/** Up to this size, beams follow a control point while it is dragged; larger designs update on release. */
export const MAX_LIVE_BEAM_SECTIONS = 40_000;

/** Approximate number of beam cross-sections a design needs, without generating any of them. */
export const estimateBeamSections = (
  axis: AxisType,
  { n, m, dX, dY }: ReferenceSurfaceBase,
  beam: BeamType
): number => {
  const width = n * dX;
  const depth = m * dY;
  const layers = beam.type === 'stack' ? beam.count : 1;
  const perLayer = getBaseAxisRays(axis).reduce((sum, { direction: d, spacingDirection }) => {
    const spacing = Math.abs(d.cross(spacingDirection));
    const lines = (width * Math.abs(d.y) + depth * Math.abs(d.x)) / spacing + 1;
    const totalLength = (width * depth) / spacing;
    const sectionsPerMeter = Math.hypot(d.x / dX, d.y / dY) / AXIS_BEAM_UV_SAMPLE_STEP;
    return sum + totalLength * sectionsPerMeter + lines * 2;
  }, 0);
  return Math.round(perLayer * layers);
};

export const isBeamDesignTooLarge = (axis: AxisType, surface: ReferenceSurfaceBase, beam: BeamType): boolean =>
  estimateBeamSections(axis, surface, beam) > MAX_BEAM_SECTIONS;
