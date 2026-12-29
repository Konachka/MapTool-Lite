import { useEffect, useState, type CSSProperties, type ReactElement } from 'react';
import type { ButtonWidget, ChoiceWidget, FormWidget, TextWidget } from './form-widgets';
import { isSideways } from './geometry';
import { measureNoteText } from './measure-text';
import type { FieldEdit, FieldValue } from './notes';
import type { OpenedPage } from './open-pdf';
import { autoFontSize } from './text-layout';

interface ControlProps<W extends FormWidget> {
  readonly widget: W;
  readonly value: FieldValue | undefined;
  readonly style: CSSProperties;
  readonly onChange: (value: FieldValue) => void;
}

function TextControl({ widget, value, style, onChange }: ControlProps<TextWidget>): ReactElement {
  const shared = {
    'aria-label': widget.label,
    value: value?.kind === 'text' ? value.text : widget.initial,
    maxLength: widget.maxLength,
    style: { ...style, textAlign: widget.align },
  };
  if (widget.multiline) {
    return (
      <textarea
        {...shared}
        onChange={(event) => {
          onChange({ kind: 'text', text: event.target.value });
        }}
      />
    );
  }
  return (
    <input
      {...shared}
      type={widget.password ? 'password' : 'text'}
      autoComplete="off"
      onChange={(event) => {
        onChange({ kind: 'text', text: event.target.value });
      }}
    />
  );
}

function ChoiceControl({
  widget,
  value,
  style,
  onChange,
}: ControlProps<ChoiceWidget>): ReactElement {
  const chosen = value?.kind === 'choice' ? value.values : widget.initial;
  return (
    <select
      aria-label={widget.label}
      disabled={widget.readOnly}
      multiple={widget.multiple}
      size={widget.list ? Math.max(2, widget.options.length) : undefined}
      value={widget.multiple ? chosen : (chosen[0] ?? '')}
      style={style}
      onChange={(event) => {
        const values = Array.from(event.target.selectedOptions, (option) => option.value);
        onChange({ kind: 'choice', values });
      }}
    >
      {!widget.multiple && chosen.length === 0 && <option value="" hidden />}
      {widget.options.map((option, index) => (
        <option key={index} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

function ButtonControl({
  widget,
  value,
  style,
  onChange,
}: ControlProps<ButtonWidget>): ReactElement {
  const pressed = value?.kind === 'button' ? value.state : widget.initial;
  return (
    <input
      type={widget.kind}
      name={widget.name}
      aria-label={widget.label}
      disabled={widget.readOnly}
      checked={pressed === widget.state}
      style={style}
      onChange={(event) => {
        onChange({ kind: 'button', state: event.target.checked ? widget.state : undefined });
      }}
    />
  );
}

function Control({ widget, ...rest }: ControlProps<FormWidget>): ReactElement {
  if (widget.kind === 'text') return <TextControl widget={widget} {...rest} />;
  if (widget.kind === 'choice') return <ChoiceControl widget={widget} {...rest} />;
  return <ButtonControl widget={widget} {...rest} />;
}

function shownText(widget: FormWidget, value: FieldValue | undefined): string {
  if (widget.kind === 'text') return value?.kind === 'text' ? value.text : widget.initial;
  if (widget.kind !== 'choice') return '';
  if (widget.list) return widget.options.map(({ label }) => label).join('\n');
  const chosen = value?.kind === 'choice' ? value.values : widget.initial;
  return widget.options.find((option) => option.value === chosen[0])?.label ?? '';
}

interface FormLayerProps {
  readonly page: OpenedPage;
  /** Screen pixels per PDF unit. */
  readonly scale: number;
  readonly fields: ReadonlyMap<string, FieldEdit>;
  readonly locked: boolean;
  readonly onChange: (name: string, edit: FieldEdit) => void;
}

export function FormLayer({ page, scale, fields, locked, onChange }: FormLayerProps): ReactElement {
  const [widgets, setWidgets] = useState<readonly FormWidget[]>([]);

  useEffect(() => {
    let closed = false;
    const load = async (): Promise<void> => {
      try {
        const found = await page.readWidgets();
        if (!closed) setWidgets(found);
      } catch (error) {
        if (!closed) console.error('Reading form fields failed', error);
      }
    };
    void load();
    return () => {
      closed = true;
    };
  }, [page]);

  return (
    <fieldset className="pdf-notes-form" disabled={locked}>
      {widgets.map((widget) => {
        const { rect, turn, fontSize, color } = widget;
        const value = fields.get(widget.name)?.value;
        const [width, height] = isSideways(turn)
          ? [rect.height, rect.width]
          : [rect.width, rect.height];
        const multiline =
          (widget.kind === 'text' && widget.multiline) || (widget.kind === 'choice' && widget.list);
        const size =
          fontSize ||
          autoFontSize(
            { text: shownText(widget, value), width, height, multiline },
            measureNoteText,
          );
        return (
          <Control
            key={widget.id}
            widget={widget}
            value={value}
            style={{
              left: (rect.x + rect.width / 2) * scale,
              top: (rect.y + rect.height / 2) * scale,
              width: width * scale,
              height: height * scale,
              rotate: `${turn}deg`,
              fontSize: size * scale,
              color,
            }}
            onChange={(next) => {
              onChange(widget.name, { widgetId: widget.id, value: next, fontSize, color });
            }}
          />
        );
      })}
    </fieldset>
  );
}
