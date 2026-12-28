import { getDepth, getSpacing, getWidth } from '@/lib/components/logic/reference-surface/base-compute';
import type { ReferenceSurfaceBase } from '@/lib/components/types/reference-surface';
import { NumericInput } from '../shared/NumericInput';

export type ReferenceSurfaceSettingsProps = {
  referenceSurface: ReferenceSurfaceBase;
  setReferenceSurface: (next: ReferenceSurfaceBase) => void;
};

const divisionLimits = { min: 1, max: 12, step: 1 };
const sizeLimits = { min: 0.01, max: 120, step: 0.05 };

/** Links store sizes in whole centimetres. */
const toCentimetres = (v: number) => Number(v.toFixed(2));

export const ReferenceSurfaceSettings: React.FC<ReferenceSurfaceSettingsProps> = ({
  referenceSurface: surface,
  setReferenceSurface
}) => (
  <section className="configurator-panel section" aria-label="Surface settings">
    <header className="configurator-panel-content-header">
      <h2 className="text-base font-semibold text-white/90">Surface</h2>
    </header>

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
        {...divisionLimits}
        label="Divisions across"
        value={surface.n}
        onChange={(n) => setReferenceSurface({ ...surface, n })}
        isInteger
      />
      <NumericInput
        {...divisionLimits}
        label="Divisions along"
        value={surface.m}
        onChange={(m) => setReferenceSurface({ ...surface, m })}
        isInteger
      />
    </div>
    <p className="m-0 text-xs text-white/70">
      Divisions set how many control points there are. Size and shape stay; using fewer can lose detail.
    </p>
  </section>
);
