import { useEffect, useId, useRef, useState, type ReactElement } from 'react';

interface CheckFieldProps {
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

export function CheckField({ label, hint, checked, onChange }: CheckFieldProps): ReactElement {
  const hintId = useId();
  return (
    <div className="settings-check">
      <label className="check">
        <input
          type="checkbox"
          checked={checked}
          aria-describedby={hint ? hintId : undefined}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
        />
        {label}
      </label>
      {hint && (
        <p id={hintId} className="hint">
          {hint}
        </p>
      )}
    </div>
  );
}

interface ChoiceFieldProps<TValue extends string> {
  readonly label: string;
  readonly hint?: string;
  readonly options: readonly { readonly value: TValue; readonly label: string }[];
  readonly value: TValue;
  readonly onChange: (value: TValue) => void;
}

export function ChoiceField<TValue extends string>({
  label,
  hint,
  options,
  value,
  onChange,
}: ChoiceFieldProps<TValue>): ReactElement {
  return (
    <div className="settings-field">
      <span>{label}</span>
      <div className="switch" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => {
              onChange(option.value);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

interface RangeFieldProps {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  readonly format: (value: number) => string;
  readonly onCommit: (value: number) => void;
}

/** Applies on release: a change of the interface size would move the slider from under the mouse. */
export function RangeField({
  label,
  min,
  max,
  step,
  value,
  format,
  onCommit,
}: RangeFieldProps): ReactElement {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<number>();
  const shown = draft ?? value;

  useEffect(() => {
    const slider = ref.current;
    if (!slider) return undefined;
    // React's onChange is the browser's `input` event; only the real `change` waits for the release.
    const commit = (): void => {
      setDraft(undefined);
      onCommit(slider.valueAsNumber);
    };
    slider.addEventListener('change', commit);
    return () => {
      slider.removeEventListener('change', commit);
    };
  }, [onCommit]);

  return (
    <div className="settings-field">
      <label htmlFor={id}>{label}</label>
      <div className="settings-range">
        <input
          ref={ref}
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={shown}
          aria-valuetext={format(shown)}
          onChange={(event) => {
            setDraft(event.target.valueAsNumber);
          }}
        />
        <output htmlFor={id}>{format(shown)}</output>
      </div>
    </div>
  );
}
