import {
  densing,
  undensing,
  schema,
  meta,
  object,
  fixed,
  int,
  bool,
  array,
  union,
  enumeration,
  pointer,
  optional
} from 'densing';

import {
  clampControlPointDelta,
  controlPointCount,
  type ControlPointDelta,
  type ControlPointDeltas,
  CONTROL_POINT_DELTA_MAX,
  CONTROL_POINT_DELTA_PRECISION
} from '@/lib/components/logic/reference-surface/control-point-deltas';
import { type AxisType, PATTERN_FIT_MIN_MAX, type PatternFit } from '@/lib/components/types/axis';
import { getDepth, getSpacing, getWidth } from '@/lib/components/logic/reference-surface/base-compute';
import {
  FLAT_SHAPE,
  SHAPE_HEIGHT_MIN_MAX,
  SHAPE_OPENING_MIN_MAX,
  type ShapeType,
  WAVE_COUNT_MIN_MAX
} from '@/lib/components/types/shape';
import type { BeamType } from '@/lib/components/types/beam';
import { BEAM_STACK_MIN_MAX } from '@/lib/components/types/beam';
import type { ReferenceSurfaceBase } from '@/lib/components/types/reference-surface';
import type { ViewSettings } from '@/components/ui/configurator/ViewSettings';

/** Wire-format version (bump when {@link CONFIGURATOR_DENSE_SCHEMA} layout changes). */
export const CONFIGURATOR_STATE_VERSION = 5;

const AXIS_PATTERN_TYPES = ['tri', 'quad', 'hex', 'octagonal'] as const;
const BEAM_TYPES = ['inline', 'stack'] as const;

const NM_MIN = 1;
const NM_MAX = 12;
const SPACING_MIN = 0.01;
const SPACING_MAX = 10;
const SPACING_PRECISION = 0.01;
/** Overall width and depth (m): the largest grid at the largest spacing of version 3. */
const EXTENT_MAX = NM_MAX * SPACING_MAX;
const AXIS_SIZE_MIN = 0.01;
const AXIS_SIZE_MAX = 5;
const AXIS_SIZE_PRECISION = 0.01;
const BEAM_DIM_MIN = 0.001;
const BEAM_DIM_MAX = 1;
const BEAM_DIM_PRECISION = 0.001;

/** Max `(n+1)×(m+1)` control vertices for `n,m ≤ 12`. */
const CONTROL_POINT_COUNT_MAX = (NM_MAX + 1) * (NM_MAX + 1);
const CONTROL_POINT_COUNT_MIN = (NM_MIN + 1) * (NM_MIN + 1);

const controlPointDeltaPointer = (max: number) =>
  meta(
    object(
      'controlPointDelta',
      fixed('x', -max, max, CONTROL_POINT_DELTA_PRECISION),
      fixed('y', -max, max, CONTROL_POINT_DELTA_PRECISION),
      fixed('z', -max, max, CONTROL_POINT_DELTA_PRECISION)
    )
  );

/** Largest move versions 2 to 4 could store. */
const OLD_DELTA_MAX = 10;

const axisTypeField = union('axisType', enumeration('type', AXIS_PATTERN_TYPES), {
  tri: [fixed('globalSize', AXIS_SIZE_MIN, AXIS_SIZE_MAX, AXIS_SIZE_PRECISION)],
  quad: [
    fixed('globalSize', AXIS_SIZE_MIN, AXIS_SIZE_MAX, AXIS_SIZE_PRECISION),
    fixed('relativeSize', AXIS_SIZE_MIN, AXIS_SIZE_MAX, AXIS_SIZE_PRECISION)
  ],
  hex: [fixed('globalSize', AXIS_SIZE_MIN, AXIS_SIZE_MAX, AXIS_SIZE_PRECISION)],
  octagonal: [
    fixed('globalSize', AXIS_SIZE_MIN, AXIS_SIZE_MAX, AXIS_SIZE_PRECISION),
    fixed('relativeSize', AXIS_SIZE_MIN, AXIS_SIZE_MAX, AXIS_SIZE_PRECISION)
  ]
});

const controlPointDeltasField = array(
  'controlPointDeltas',
  CONTROL_POINT_COUNT_MIN,
  CONTROL_POINT_COUNT_MAX,
  optional('delta', pointer('value', 'controlPointDelta'), null)
);

const beamField = union('beam', enumeration('type', BEAM_TYPES), {
  inline: [
    fixed('width', BEAM_DIM_MIN, BEAM_DIM_MAX, BEAM_DIM_PRECISION),
    fixed('height', BEAM_DIM_MIN, BEAM_DIM_MAX, BEAM_DIM_PRECISION)
  ],
  stack: [
    fixed('width', BEAM_DIM_MIN, BEAM_DIM_MAX, BEAM_DIM_PRECISION),
    fixed('height', BEAM_DIM_MIN, BEAM_DIM_MAX, BEAM_DIM_PRECISION),
    int('count', BEAM_STACK_MIN_MAX.min, BEAM_STACK_MIN_MAX.max),
    bool('up')
  ]
});

const viewSettingsField = object(
  'viewSettings',
  bool('showAxis'),
  bool('showAxis3d'),
  bool('showBeam'),
  bool('showReferenceSurfaceVisualisation'),
  bool('showDividedFaceEdges'),
  bool('showWireframe'),
  bool('showBottomPlane')
);

/** Layout of versions 2 and 3 (spacing instead of overall size). Only for reading; never change it. */
const VERSION_3_SCHEMA = schema(
  controlPointDeltaPointer(OLD_DELTA_MAX),
  int('version', 0, 255),
  axisTypeField,
  object(
    'referenceSurfaceBase',
    int('n', NM_MIN, NM_MAX),
    int('m', NM_MIN, NM_MAX),
    fixed('dX', SPACING_MIN, SPACING_MAX, SPACING_PRECISION),
    fixed('dY', SPACING_MIN, SPACING_MAX, SPACING_PRECISION)
  ),
  controlPointDeltasField,
  beamField,
  viewSettingsField
);

const patternFitField = optional(
  'patternFit',
  object(
    'fit',
    int('across', PATTERN_FIT_MIN_MAX.min, PATTERN_FIT_MIN_MAX.max),
    optional('along', int('repeats', PATTERN_FIT_MIN_MAX.min, PATTERN_FIT_MIN_MAX.max), null)
  ),
  null
);

const extentField = object(
  'extent',
  int('n', NM_MIN, NM_MAX),
  int('m', NM_MIN, NM_MAX),
  fixed('width', SPACING_MIN, EXTENT_MAX, SPACING_PRECISION),
  fixed('depth', SPACING_MIN, EXTENT_MAX, SPACING_PRECISION)
);

const heightField = fixed('height', SHAPE_HEIGHT_MIN_MAX.min, SHAPE_HEIGHT_MIN_MAX.max, SPACING_PRECISION);
const openingField = fixed('opening', SHAPE_OPENING_MIN_MAX.min, SHAPE_OPENING_MIN_MAX.max, SPACING_PRECISION);

/** Layout of version 4 (no starting shape). Only for reading; never change it. */
const VERSION_4_SCHEMA = schema(
  controlPointDeltaPointer(OLD_DELTA_MAX),
  int('version', 0, 255),
  axisTypeField,
  patternFitField,
  extentField,
  controlPointDeltasField,
  beamField,
  viewSettingsField
);

export const CONFIGURATOR_DENSE_SCHEMA = schema(
  controlPointDeltaPointer(CONTROL_POINT_DELTA_MAX),
  int('version', 0, 255),
  axisTypeField,
  patternFitField,
  extentField,
  union('shape', enumeration('type', ['flat', 'arch', 'dome', 'saddle', 'wave']), {
    flat: [],
    arch: [heightField, openingField],
    dome: [heightField, openingField],
    saddle: [heightField],
    wave: [heightField, int('count', WAVE_COUNT_MIN_MAX.min, WAVE_COUNT_MIN_MAX.max)]
  }),
  controlPointDeltasField,
  beamField,
  viewSettingsField
);

/** Payload shape consumed and produced by {@link CONFIGURATOR_DENSE_SCHEMA}. */
export type DenseConfiguratorState = {
  version: number;
  axisType: AxisType;
  patternFit: PatternFit | null;
  extent: { n: number; m: number; width: number; depth: number };
  shape: ShapeType;
  controlPointDeltas: ControlPointDeltas;
  beam: BeamType;
  viewSettings: ViewSettings;
};

/** Configurator React state mirrored in {@link page.tsx}. */
export type ConfiguratorState = {
  axisType: AxisType;
  referenceSurfaceBase: ReferenceSurfaceBase;
  shape: ShapeType;
  controlPointDeltas: ControlPointDeltas;
  beam: BeamType;
  viewSettings: ViewSettings;
};

export { type ControlPointDelta, type ControlPointDeltas };
export {
  emptyControlPointDeltas,
  resolveControlPoints
} from '@/lib/components/logic/reference-surface/control-point-deltas';

const assertControlPointDeltaCount = (base: ReferenceSurfaceBase, deltas: ControlPointDeltas) => {
  const expected = controlPointCount(base);
  if (deltas.length !== expected) {
    throw new Error(`controlPointDeltas length ${deltas.length} !== (n+1)×(m+1) = ${expected}`);
  }
};

const normalizeDenseDeltas = (deltas: ControlPointDeltas): ControlPointDeltas =>
  deltas.map((d) => (d === null ? null : clampControlPointDelta(d)));

export const configuratorStateToDense = (state: ConfiguratorState): DenseConfiguratorState => {
  assertControlPointDeltaCount(state.referenceSurfaceBase, state.controlPointDeltas);
  const { n, m } = state.referenceSurfaceBase;
  return {
    version: CONFIGURATOR_STATE_VERSION,
    axisType: state.axisType,
    patternFit: state.axisType.fit ?? null,
    extent: { n, m, width: getWidth(state.referenceSurfaceBase), depth: getDepth(state.referenceSurfaceBase) },
    shape: state.shape,
    controlPointDeltas: normalizeDenseDeltas(state.controlPointDeltas),
    beam: state.beam,
    viewSettings: state.viewSettings
  };
};

type Version4State = Omit<DenseConfiguratorState, 'shape'>;

/** Before version 5 every surface started flat. */
const upgradeVersion4 = (dense: Version4State): DenseConfiguratorState => ({ ...dense, shape: FLAT_SHAPE });

type Version3State = Omit<Version4State, 'extent' | 'patternFit'> & { referenceSurfaceBase: ReferenceSurfaceBase };

/** Version 2 had no ground plane setting; version 3 stored the spacing and always sized patterns in metres. */
const upgradeVersion3 = ({ referenceSurfaceBase: base, ...rest }: Version3State): DenseConfiguratorState =>
  upgradeVersion4({
    ...rest,
    viewSettings: rest.version === 2 ? { ...rest.viewSettings, showBottomPlane: true } : rest.viewSettings,
    patternFit: null,
    extent: { n: base.n, m: base.m, width: getWidth(base), depth: getDepth(base) }
  });

/** Removes decoding noise such as 0.030000000000000002; every stored value has at most three decimals. */
const roundValues = <T extends object>(values: T): T =>
  Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, typeof v === 'number' ? Number(v.toFixed(3)) : v])
  ) as T;

export const denseToConfiguratorState = (dense: DenseConfiguratorState): ConfiguratorState => {
  const { n, m, width, depth } = roundValues(dense.extent);
  const referenceSurfaceBase = { n, m, dX: getSpacing(width, n), dY: getSpacing(depth, m) };
  assertControlPointDeltaCount(referenceSurfaceBase, dense.controlPointDeltas);
  return {
    axisType: { ...roundValues(dense.axisType), fit: dense.patternFit },
    referenceSurfaceBase,
    shape: roundValues(dense.shape),
    controlPointDeltas: normalizeDenseDeltas(dense.controlPointDeltas),
    beam: roundValues(dense.beam),
    viewSettings: dense.viewSettings
  };
};

/** Pack configurator state into a dense URL-safe string. */
export const encodeConfiguratorState = (state: ConfiguratorState): string =>
  densing(CONFIGURATOR_DENSE_SCHEMA, configuratorStateToDense(state));

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** The version is the first byte: six bits of the first character and two of the second. */
const readVersion = (encoded: string): number =>
  BASE64URL.indexOf(encoded.charAt(0)) * 4 + (BASE64URL.indexOf(encoded.charAt(1)) >> 4);

/** Restore configurator state from a dense string of any version still supported. */
export const decodeConfiguratorState = (encoded: string): ConfiguratorState => {
  const version = readVersion(encoded);
  switch (version) {
    case CONFIGURATOR_STATE_VERSION:
      return denseToConfiguratorState(undensing(CONFIGURATOR_DENSE_SCHEMA, encoded) as DenseConfiguratorState);
    case 4:
      return denseToConfiguratorState(upgradeVersion4(undensing(VERSION_4_SCHEMA, encoded) as Version4State));
    case 3:
      return denseToConfiguratorState(upgradeVersion3(undensing(VERSION_3_SCHEMA, encoded) as Version3State));
    case 2:
      // Lacks the final flag; one padding character supplies its bit.
      return denseToConfiguratorState(upgradeVersion3(undensing(VERSION_3_SCHEMA, `${encoded}A`) as Version3State));
    default:
      throw new Error(`Unsupported configurator state version ${version}`);
  }
};

/** Canonical dense string used when no `?state=` is provided. */
export const DEFAULT_CONFIGURATOR_STATE =
  'A0YmNEJUlSDPufaWL6H0HCL6H0HCrVn2li-h9BwgvofQcIvofRLC-h9EsAvofRLC-h9EsC-h9BwgvofQcLPtaqWL6H0HCL6H0HCrVWqliMYOmV';

export const createDefaultConfiguratorState = (): ConfiguratorState =>
  decodeConfiguratorState(DEFAULT_CONFIGURATOR_STATE);

export type LoadedConfiguratorState = {
  state: ConfiguratorState;
  /** False when a string was given but could not be decoded, so `state` is the default. */
  readable: boolean;
};

/** Decode a URL state string, falling back to {@link DEFAULT_CONFIGURATOR_STATE}. */
export const loadConfiguratorState = (encoded: string | null | undefined): LoadedConfiguratorState => {
  const raw = encoded?.trim();
  if (!raw) return { state: createDefaultConfiguratorState(), readable: true };
  try {
    return { state: decodeConfiguratorState(raw), readable: true };
  } catch {
    return { state: createDefaultConfiguratorState(), readable: false };
  }
};
