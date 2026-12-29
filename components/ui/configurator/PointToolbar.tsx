'use client';

import { useEffect } from 'react';
import type { Vector3 } from 'three';

import { type ConstraintAxis, useR3FStore } from '@/store/r3f-store';
import { NumericInput } from '../shared/NumericInput';
import { SegmentedSelect } from '../shared/SegmentedSelect';

const AXIS_OPTIONS: { value: ConstraintAxis; label: string }[] = [
  { value: 'x', label: 'X' },
  { value: 'y', label: 'Y' },
  { value: 'z', label: 'Z' }
];

/** Direction switch and exact value for the selected guide or point, shown while there are any. */
export const PointToolbar: React.FC<{ positions: Vector3[]; onChange: (positions: Vector3[], from: Vector3[]) => void }> = ({
  positions,
  onChange
}) => {
  const axis = useR3FStore((s) => s.controlPointConstraint);
  const setAxis = useR3FStore((s) => s.setControlPointConstraint);
  const selected = useR3FStore((s) => s.selectedControlPoint);
  const position = selected === null ? undefined : positions[selected];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'x' || e.key === 'y' || e.key === 'z') setAxis(e.key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setAxis]);

  return (
    <div className="point-toolbar">
      <SegmentedSelect aria-label="Move direction" options={AXIS_OPTIONS} value={axis} onChange={setAxis} />
      {position ? (
        <NumericInput
          key={`${selected}-${axis}`}
          ariaLabel={`Point ${axis.toUpperCase()} position in metres`}
          value={Number(position[axis].toFixed(2))}
          step={0.01}
          onChange={(value) => {
            const move = (p: Vector3, i: number) => (i === selected ? p.clone().setComponent('xyz'.indexOf(axis), value) : p);
            onChange(positions.map(move), positions);
          }}
        />
      ) : (
        <span className="px-2 text-xs text-white/70">Tap a handle</span>
      )}
    </div>
  );
};
