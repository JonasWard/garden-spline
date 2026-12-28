import { getDepth, getSpacing, getWidth } from '@/lib/components/logic/reference-surface/base-compute';
import type { ReferenceSurfaceBase } from '@/lib/components/types/reference-surface';
import {
  DEFAULT_SHAPES,
  getMinimumDivisions,
  SHAPE_HEIGHT_MIN_MAX,
  SHAPE_OPENING_MIN_MAX,
  type ShapeType,
  WAVE_COUNT_MIN_MAX
} from '@/lib/components/types/shape';
import { NumericInput } from '../shared/NumericInput';
import { Select } from '../shared/Select';

export type ReferenceSurfaceSettingsProps = {
  referenceSurface: ReferenceSurfaceBase;
  setReferenceSurface: (next: ReferenceSurfaceBase) => void;
  shape: ShapeType;
  setShape: (next: ShapeType) => void;
  /** Present while points have been moved by hand. */
  onResetMoves?: () => void;
  /** Present while moves made earlier on this shape can be brought back. */
  onRestoreMoves?: () => void;
};

const shapeOptions: { value: ShapeType['type']; label: string }[] = [
  { value: 'flat', label: 'Flat' },
  { value: 'arch', label: 'Arch' },
  { value: 'dome', label: 'Dome on four corners' },
  { value: 'saddle', label: 'Saddle' },
  { value: 'wave', label: 'Wave' }
];

/** Fields of the chosen shape. An opening can never be higher than the shape itself. */
const ShapeFields: React.FC<{ shape: ShapeType; setShape: (next: ShapeType) => void }> = ({ shape, setShape }) => {
  if (shape.type === 'flat') return null;
  return (
    <div className="grid grid-cols-2 gap-2">
      <NumericInput
        {...SHAPE_HEIGHT_MIN_MAX}
        step={0.1}
        label="Height (m)"
        value={shape.height}
        onChange={(v) => {
          const height = toCentimetres(v);
          setShape('opening' in shape ? { ...shape, height, opening: Math.min(shape.opening, height) } : { ...shape, height });
        }}
      />
      {'opening' in shape && (
        <NumericInput
          min={SHAPE_OPENING_MIN_MAX.min}
          max={shape.height}
          step={0.1}
          label="Opening (m)"
          value={shape.opening}
          onChange={(v) => setShape({ ...shape, opening: toCentimetres(v) })}
        />
      )}
      {shape.type === 'wave' && (
        <NumericInput
          {...WAVE_COUNT_MIN_MAX}
          label="Waves"
          value={shape.count}
          onChange={(count) => setShape({ ...shape, count })}
          isInteger
        />
      )}
    </div>
  );
};

const MAX_DIVISIONS = 12;
const sizeLimits = { min: 0.01, max: 120, step: 0.05 };

/** Links store sizes in whole centimetres. */
const toCentimetres = (v: number) => Number(v.toFixed(2));

export const ReferenceSurfaceSettings: React.FC<ReferenceSurfaceSettingsProps> = ({
  referenceSurface: surface,
  setReferenceSurface,
  shape,
  setShape,
  onResetMoves,
  onRestoreMoves
}) => (
  <section className="configurator-panel section" aria-label="Surface settings">
    <header className="configurator-panel-content-header">
      <h2 className="text-base font-semibold text-white/90">Surface</h2>
    </header>

    <Select
      label="Shape"
      options={shapeOptions}
      value={shape.type}
      onChange={(type) => setShape(DEFAULT_SHAPES[type as ShapeType['type']])}
    />
    <ShapeFields shape={shape} setShape={setShape} />

    <div className="grid grid-cols-2 gap-2">
      <NumericInput
        {...sizeLimits}
        label="Width (m)"
        value={getWidth(surface)}
        onChange={(width) => setReferenceSurface({ ...surface, dX: getSpacing(toCentimetres(width), surface.n) })}
      />
      <NumericInput
        {...sizeLimits}
        label="Depth (m)"
        value={getDepth(surface)}
        onChange={(depth) => setReferenceSurface({ ...surface, dY: getSpacing(toCentimetres(depth), surface.m) })}
      />
      <NumericInput
        min={getMinimumDivisions(shape).n}
        max={MAX_DIVISIONS}
        label="Divisions across"
        value={surface.n}
        onChange={(n) => setReferenceSurface({ ...surface, n })}
        isInteger
      />
      <NumericInput
        min={getMinimumDivisions(shape).m}
        max={MAX_DIVISIONS}
        label="Divisions along"
        value={surface.m}
        onChange={(m) => setReferenceSurface({ ...surface, m })}
        isInteger
      />
    </div>
    <p className="m-0 text-xs text-white/70">
      Divisions set how many control points there are. Size and shape stay; using fewer can lose detail.
    </p>
    {(onResetMoves ?? onRestoreMoves) && (
      <button
        type="button"
        className="min-h-11 rounded-lg border border-white/20 px-3 text-sm text-white hover:border-white/40"
        onClick={onResetMoves ?? onRestoreMoves}
      >
        {onResetMoves ? 'Reset moved points' : 'Bring back moved points'}
      </button>
    )}
  </section>
);
