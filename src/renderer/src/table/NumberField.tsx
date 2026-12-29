import { useState, type ReactElement } from 'react';

interface NumberFieldProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly onChange: (value: number) => void;
}

/** Lets the user pass through invalid text while typing and reports only values in range. */
export function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: NumberFieldProps): ReactElement {
  const [draft, setDraft] = useState<string>();

  const edit = (text: string): void => {
    setDraft(text);
    const parsed = Number(text);
    if (text.trim() && parsed >= min && parsed <= max) onChange(parsed);
  };

  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        value={draft ?? value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => {
          edit(event.target.value);
        }}
        onBlur={() => {
          setDraft(undefined);
        }}
      />
    </label>
  );
}
