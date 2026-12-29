import { useState, type ReactElement } from 'react';
import type { Translate } from '../App';
import { useDraft } from './use-draft';

const NAME_LENGTH = 200;
export const COUNT_LIMIT = 1_000_000;

interface TextFieldProps {
  readonly label: string;
  readonly value: string;
  readonly readOnly: boolean;
  readonly maxLength?: number;
  readonly hint?: string;
  readonly onChange: (value: string) => void;
}

export function TextField({
  label,
  value,
  readOnly,
  maxLength = NAME_LENGTH,
  hint,
  onChange,
}: TextFieldProps): ReactElement {
  const { text, edit, finish } = useDraft(value, onChange);
  return (
    <label className="sheet-field">
      <span>{label}</span>
      <input
        type="text"
        value={text}
        readOnly={readOnly}
        maxLength={maxLength}
        onChange={(event) => {
          edit(event.target.value);
        }}
        onBlur={finish}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}

interface NumberFieldProps {
  readonly label: string;
  readonly value: number | null;
  readonly min: number;
  readonly max: number;
  readonly readOnly: boolean;
  /** Shows the label only to screen readers, where the surroundings already explain the number. */
  readonly compact?: boolean;
  readonly placeholder?: string;
  readonly onChange: (value: number) => void;
  /** Without it an empty field goes back to its last value. */
  readonly onClear?: () => void;
}

/** Whole numbers only. A number out of range is not sent, and the field returns to the stored one. */
export function NumberField({
  label,
  value,
  min,
  max,
  readOnly,
  compact = false,
  placeholder,
  onChange,
  onClear,
}: NumberFieldProps): ReactElement {
  const { text, edit, finish } = useDraft(value === null ? '' : String(value), (typed) => {
    const parsed = Number(typed);
    if (!typed.trim()) onClear?.();
    else if (Number.isInteger(parsed) && parsed >= min && parsed <= max) onChange(parsed);
  });
  const input = (
    <input
      type="number"
      value={text}
      min={min}
      max={max}
      readOnly={readOnly}
      placeholder={placeholder}
      aria-label={compact ? label : undefined}
      onChange={(event) => {
        edit(event.target.value);
      }}
      onBlur={finish}
    />
  );
  if (compact) return input;
  return (
    <label className="sheet-field">
      <span>{label}</span>
      {input}
    </label>
  );
}

interface SelectFieldProps<TValue extends string> {
  readonly label: string;
  readonly value: TValue;
  readonly options: readonly { readonly value: TValue; readonly label: string }[];
  readonly readOnly: boolean;
  readonly onChange: (value: TValue) => void;
}

export function SelectField<TValue extends string>({
  label,
  value,
  options,
  readOnly,
  onChange,
}: SelectFieldProps<TValue>): ReactElement {
  return (
    <label className="sheet-field">
      <span>{label}</span>
      <select
        value={value}
        disabled={readOnly}
        onChange={(event) => {
          const chosen = options.find((option) => option.value === event.target.value);
          if (chosen) onChange(chosen.value);
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

interface CheckFieldProps {
  readonly label: string;
  readonly checked: boolean;
  readonly readOnly: boolean;
  readonly onChange: (checked: boolean) => void;
}

export function CheckField({ label, checked, readOnly, onChange }: CheckFieldProps): ReactElement {
  return (
    <label className="sheet-check">
      <input
        type="checkbox"
        checked={checked}
        disabled={readOnly}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      {label}
    </label>
  );
}

interface StepperProps {
  readonly t: Translate;
  readonly name: string;
  readonly value: number;
  readonly max: number;
  /** Written after the number, such as " / 15". */
  readonly suffix?: string;
  readonly readOnly: boolean;
  readonly onStep: (delta: 1 | -1) => void;
}

export function Stepper({
  t,
  name,
  value,
  max,
  suffix = '',
  readOnly,
  onStep,
}: StepperProps): ReactElement {
  return (
    <span className="sheet-stepper">
      {!readOnly && (
        <button
          type="button"
          aria-label={t('sheet.decrease', { name })}
          disabled={value <= 0}
          onClick={() => {
            onStep(-1);
          }}
        >
          −
        </button>
      )}
      <output>
        <strong>{value}</strong>
        {suffix}
      </output>
      {!readOnly && (
        <button
          type="button"
          aria-label={t('sheet.increase', { name })}
          disabled={value >= max}
          onClick={() => {
            onStep(1);
          }}
        >
          +
        </button>
      )}
    </span>
  );
}

interface RemoveButtonProps {
  readonly t: Translate;
  readonly name: string;
  readonly onRemove: () => void;
}

export function RemoveButton({ t, name, onRemove }: RemoveButtonProps): ReactElement {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        className="sheet-button"
        onClick={() => {
          setAsking(true);
        }}
      >
        {t('sheet.remove')}
      </button>
    );
  }
  return (
    <span
      className="sheet-remove"
      role="group"
      aria-label={t('sheet.remove.question', { name })}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        setAsking(false);
      }}
    >
      <span>{t('sheet.remove.question', { name })}</span>
      <button type="button" className="sheet-button sheet-danger" onClick={onRemove}>
        {t('sheet.remove')}
      </button>
      <button
        type="button"
        className="sheet-button"
        autoFocus
        onClick={() => {
          setAsking(false);
        }}
      >
        {t('sheet.remove.cancel')}
      </button>
    </span>
  );
}
