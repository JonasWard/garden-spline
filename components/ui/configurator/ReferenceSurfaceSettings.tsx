import { getDepth, getSpacing, getWidth, withDivisions } from '@/lib/components/logic/reference-surface/base-compute';
import type { ReferenceSurfaceBase } from '@/lib/components/types/reference-surface';
import { DEFAULT_SHAPES, type ShapeType } from '@/lib/components/types/shape';
import { NumericInput } from '../shared/NumericInput';
import { Select } from '../shared/Select';

const startOptions: { value: ShapeType['type'] | ''; label: string }[] = [
  { value: '', label: 'Choose a shape…' },
  { value: 'flat', label: 'Flat' },
  { value: 'arch', label: 'Arch' },
  { value: 'dome', label: 'Dome on four corners' },
  { value: 'saddle', label: 'Saddle' },
  { value: 'wave', label: 'Wave' }
];

/** Links store sizes in whole centimetres. */
const sizeLimits = { min: 0.01, max: 120, step: 0.05, decimals: 2 };
const divisionLimits = { min: 1, max: 12, isInteger: true };

export const ReferenceSurfaceSettings: React.FC<{
  referenceSurface: ReferenceSurfaceBase;
  setReferenceSurface: (next: ReferenceSurfaceBase) => void;
  startFrom: (shape: ShapeType) => void;
}> = ({ referenceSurface: surface, setReferenceSurface, startFrom }) => {
  const { n, m, dX, dY } = surface;
  return (
    <section className="configurator-panel section" aria-label="Surface settings">
      <header className="configurator-panel-content-header">
        <h2 className="text-base font-semibold text-white/90">Surface</h2>
      </header>

      <Select
        label="Start over from"
        options={startOptions}
        value=""
        onChange={(type) => type && startFrom(DEFAULT_SHAPES[type as ShapeType['type']])}
      />

      <div className="grid grid-cols-2 gap-2">
        <NumericInput
          {...sizeLimits}
          label="Width (m)"
          value={getWidth(surface)}
          onChange={(width) => setReferenceSurface({ n, m, dX: getSpacing(width, n), dY })}
        />
        <NumericInput
          {...sizeLimits}
          label="Depth (m)"
          value={getDepth(surface)}
          onChange={(depth) => setReferenceSurface({ n, m, dX, dY: getSpacing(depth, m) })}
        />
        <NumericInput
          {...divisionLimits}
          label="Divisions across"
          value={n}
          onChange={(next) => setReferenceSurface(withDivisions(surface, next, m))}
        />
        <NumericInput
          {...divisionLimits}
          label="Divisions along"
          value={m}
          onChange={(next) => setReferenceSurface(withDivisions(surface, n, next))}
        />
      </div>
      <p className="m-0 text-xs text-white/70">
        Starting over replaces all points; your browser&apos;s back button brings them back.
      </p>
    </section>
  );
};
