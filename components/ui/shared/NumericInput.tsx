import { type Ref, useEffect, useState } from 'react';
import { LabelWrapper } from './LabelWrapper';
import { parseNumericInput } from './numeric-value';

export const NumericInput: React.FC<{
  isInteger?: boolean;
  /** Typed values are rounded to this many decimals. */
  decimals?: number;
  min?: number;
  max?: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
  inputRef?: Ref<HTMLInputElement>;
  label?: string;
  /** Accessible name when there is no visible label. */
  ariaLabel?: string;
  onFocus?: () => void;
  /** Return `false` to skip commit on blur (e.g. Escape). */
  onBlur?: () => boolean | void;
}> = ({ value, onChange, inputRef, step = 1, isInteger = false, decimals, label, ariaLabel, min, max, onFocus, onBlur }) => {
  const [internalValue, setInternalValue] = useState<string>(value.toString());

  useEffect(() => {
    setInternalValue(value.toString());
  }, [value]);

  /** Reports only real changes, so passing through a field never triggers a reset. */
  const commit = () => {
    const parsed = parseNumericInput(internalValue, { min, max, isInteger, decimals });
    setInternalValue((parsed ?? value).toString());
    if (parsed !== null && parsed !== value) onChange(parsed);
  };

  /** The browser's stepper buttons only produce a click; half-typed text is left alone. */
  const commitStepper = () => {
    if (parseNumericInput(internalValue, { min, max, isInteger, decimals }) !== null) commit();
  };

  return (
    <LabelWrapper label={label}>
      <input
        type="number"
        aria-label={ariaLabel}
        className="bg-black/30 border border-white/20 rounded-lg px-3 py-2 outline-none focus:border-[#f3d5a3] text-white w-full min-w-[7.5rem]"
        ref={inputRef}
        value={internalValue}
        onChange={(e) => setInternalValue(e.target.value)}
        onFocus={onFocus}
        onBlur={() => {
          if (onBlur?.() === false) {
            setInternalValue(value.toString());
            return;
          }
          commit();
        }}
        onClick={commitStepper}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          }
        }}
        min={min}
        max={max}
        step={step}
      />
    </LabelWrapper>
  );
};
