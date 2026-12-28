import { getFittedRepeats } from '@/lib/components/logic/axis/pattern-layout';
import { getWidth } from '@/lib/components/logic/reference-surface/base-compute';
import { trimType } from '@/lib/components/react-helpers/type-stripper';
import { type AxisType, DEFAULT_AXIS_BASES, PATTERN_FIT_MIN_MAX } from '@/lib/components/types/axis';
import type { ReferenceSurfaceBase } from '@/lib/components/types/reference-surface';
import { CheckboxHelper } from '../shared/CheckboxHelper';
import { NumericInput } from '../shared/NumericInput';
import { Select } from '../shared/Select';

export type AxisSettingsProps = {
  axis: AxisType;
  setAxis: (next: AxisType) => void;
  surface: ReferenceSurfaceBase;
};

const axisPatternOptions: { value: AxisType['type']; label: string }[] = [
  { value: 'tri', label: 'Triangular' },
  { value: 'hex', label: 'Hex' },
  { value: 'quad', label: 'Quad' },
  { value: 'octagonal', label: 'Octagonal' }
];

const sizingOptions = [
  { value: 'size', label: 'Size in metres' },
  { value: 'repeats', label: 'Repeats, fitted to the edges' }
];

const minMaxStep = { min: 0.01, max: 5, step: 0.05 };

const describeStretch = (stretch: number): string => {
  const percent = Math.round((stretch - 1) * 100);
  if (percent === 0) return 'Cells keep their regular shape.';
  return `Cells are ${Math.abs(percent)}% ${percent > 0 ? 'longer' : 'shorter'} than regular, to fit the edges.`;
};

export const AxisSettings: React.FC<AxisSettingsProps> = ({ axis, setAxis, surface }) => {
  const fitted = getFittedRepeats(axis, surface);

  /** Starts from the number of repeats closest to the current size. */
  const setSizing = (sizing: string) => {
    if (sizing === 'size') return setAxis({ ...axis, fit: null });
    const { min, max } = PATTERN_FIT_MIN_MAX;
    const across = Math.max(min, Math.min(max, Math.round(getWidth(surface) / axis.globalSize)));
    setAxis({ ...axis, fit: { across, along: null } });
  };

  return (
    <section className="configurator-panel section" aria-label="Pattern settings">
      <header className="configurator-panel-content-header">
        <h2 className="text-base font-semibold text-white/90">Pattern</h2>
      </header>

      <Select
        label="Pattern"
        options={axisPatternOptions}
        onChange={(k) => setAxis({ ...DEFAULT_AXIS_BASES[k as AxisType['type']], ...trimType(axis) })}
        value={axis.type}
      />
      <Select label="Set by" options={sizingOptions} onChange={setSizing} value={fitted ? 'repeats' : 'size'} />

      <div className="grid grid-cols-2 gap-2 w-full">
        {fitted ? (
          <>
            <NumericInput
              label="Repeats across"
              value={fitted.across}
              onChange={(across) => setAxis({ ...axis, fit: { across, along: axis.fit?.along ?? null } })}
              {...PATTERN_FIT_MIN_MAX}
              isInteger
            />
            <NumericInput
              label="Repeats along"
              value={fitted.along}
              onChange={(along) => setAxis({ ...axis, fit: { across: fitted.across, along } })}
              {...PATTERN_FIT_MIN_MAX}
              isInteger
            />
          </>
        ) : (
          <NumericInput
            label="Size (m)"
            value={axis.globalSize}
            onChange={(v) => setAxis({ ...axis, globalSize: v })}
            {...minMaxStep}
          />
        )}
        {axis.type === 'quad' || axis.type === 'octagonal' ? (
          <NumericInput
            label="Gap ratio"
            value={axis.relativeSize}
            onChange={(v) => setAxis({ ...axis, relativeSize: v })}
            {...minMaxStep}
          />
        ) : null}
      </div>
      {fitted && (
        <>
          <CheckboxHelper
            label="Keep cells regular"
            checked={!axis.fit?.along}
            onChange={() =>
              setAxis({ ...axis, fit: { across: fitted.across, along: axis.fit?.along ? null : fitted.along } })
            }
          />
          <p className="m-0 text-xs text-white/70">{describeStretch(fitted.stretch)}</p>
        </>
      )}
    </section>
  );
};
