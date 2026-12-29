import { z } from 'zod';
import { pdfRectToView, toRotation, type PageGeometry, type Rect, type Rotation } from './geometry';

interface WidgetBase {
  readonly id: string;
  /** Full name of the field; widgets with the same name show the same value. */
  readonly name: string;
  readonly label: string;
  readonly rect: Rect;
  /** Clockwise turn of the text inside the field, as seen on the page. */
  readonly turn: Rotation;
  readonly readOnly: boolean;
  readonly fontSize: number;
  readonly color: string;
}

export interface TextWidget extends WidgetBase {
  readonly kind: 'text';
  readonly multiline: boolean;
  readonly password: boolean;
  readonly maxLength: number | undefined;
  readonly align: 'left' | 'center' | 'right';
  readonly initial: string;
}

export interface ChoiceWidget extends WidgetBase {
  readonly kind: 'choice';
  readonly multiple: boolean;
  /** A list that stays open instead of dropping down. */
  readonly list: boolean;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly initial: readonly string[];
}

export interface ButtonWidget extends WidgetBase {
  readonly kind: 'checkbox' | 'radio';
  readonly state: string;
  readonly initial: string | undefined;
}

export type FormWidget = TextWidget | ChoiceWidget | ButtonWidget;

const text = z.string().nullish();
const flag = z.boolean().optional();

const commonShape = {
  subtype: z.literal('Widget'),
  id: z.string(),
  fieldName: z.string(),
  alternativeText: text,
  rect: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  rotation: z.number().optional(),
  readOnly: flag,
  hidden: flag,
  noHTML: flag,
  defaultAppearanceData: z
    .object({
      fontSize: z.number().nonnegative().catch(0),
      fontColor: z.custom<ArrayLike<number>>((value) => value instanceof Uint8ClampedArray),
    })
    .optional()
    .catch(undefined),
};

const widgetSchema = z.discriminatedUnion('fieldType', [
  z.object({
    ...commonShape,
    fieldType: z.literal('Tx'),
    fieldValue: text,
    multiLine: flag,
    password: flag,
    maxLen: z.number().optional(),
    textAlignment: z.number().nullish(),
  }),
  z.object({
    ...commonShape,
    fieldType: z.literal('Ch'),
    fieldValue: z.array(z.string()),
    combo: flag,
    multiSelect: flag,
    options: z.array(z.object({ exportValue: text, displayValue: text })),
  }),
  z.object({
    ...commonShape,
    fieldType: z.literal('Btn'),
    fieldValue: z.unknown(),
    checkBox: flag,
    radioButton: flag,
    exportValue: text,
    buttonValue: text,
  }),
]);

type RawWidget = z.infer<typeof widgetSchema>;

const ALIGNMENTS = ['left', 'center', 'right'] as const;
const OFF = 'Off';
const HEX = 16;

const toHexColor = (channels: ArrayLike<number>): string =>
  `#${Array.from({ length: 3 }, (_, index) =>
    (channels[index] ?? 0).toString(HEX).padStart(2, '0'),
  ).join('')}`;

function toButton(
  raw: Extract<RawWidget, { fieldType: 'Btn' }>,
  base: WidgetBase,
): ButtonWidget | undefined {
  const state = raw.radioButton ? raw.buttonValue : raw.exportValue;
  // Push buttons run scripts, and a radio button without a picture has no value to choose.
  if (!state || (!raw.radioButton && !raw.checkBox)) return undefined;
  const { fieldValue } = raw;
  const isOn = typeof fieldValue === 'string' && fieldValue !== OFF;
  return {
    ...base,
    kind: raw.radioButton ? 'radio' : 'checkbox',
    state,
    initial: isOn ? fieldValue : undefined,
  };
}

function toChoice(raw: Extract<RawWidget, { fieldType: 'Ch' }>, base: WidgetBase): ChoiceWidget {
  const options = raw.options.map(({ exportValue, displayValue }) => ({
    value: exportValue ?? displayValue ?? '',
    label: displayValue ?? exportValue ?? '',
  }));
  // Some lists allow a value of one's own, which is then missing among the options.
  const own = raw.fieldValue.filter((value) => !options.some((option) => option.value === value));
  return {
    ...base,
    kind: 'choice',
    multiple: raw.multiSelect ?? false,
    list: !raw.combo,
    options: [...options, ...own.map((value) => ({ value, label: value }))],
    initial: raw.fieldValue,
  };
}

function toText(
  raw: Extract<RawWidget, { fieldType: 'Tx' }>,
  base: WidgetBase,
): TextWidget | undefined {
  // The page itself is drawn with the text of read-only fields.
  if (raw.readOnly) return undefined;
  return {
    ...base,
    kind: 'text',
    multiline: raw.multiLine ?? false,
    password: raw.password ?? false,
    maxLength: raw.maxLen ? raw.maxLen : undefined,
    align: ALIGNMENTS[raw.textAlignment ?? 0] ?? 'left',
    initial: (raw.fieldValue ?? '').replaceAll('\r\n', '\n').replaceAll('\r', '\n'),
  };
}

/** Picks the fillable fields out of what pdf.js found on a page; the file is not trusted. */
export function readWidgets(
  annotations: readonly unknown[],
  page: PageGeometry,
): readonly FormWidget[] {
  return annotations.flatMap((annotation): readonly FormWidget[] => {
    const parsed = widgetSchema.safeParse(annotation);
    if (!parsed.success) return [];
    const raw = parsed.data;
    if (raw.hidden || raw.noHTML) return [];
    const base: WidgetBase = {
      id: raw.id,
      name: raw.fieldName,
      label: raw.alternativeText || raw.fieldName,
      rect: pdfRectToView(page, raw.rect),
      // A field turns its content counter-clockwise, usually to undo the turn of the page.
      turn: toRotation(page.rotation - (raw.rotation ?? 0)),
      readOnly: raw.readOnly ?? false,
      fontSize: raw.defaultAppearanceData?.fontSize ?? 0,
      color: toHexColor(raw.defaultAppearanceData?.fontColor ?? []),
    };
    if (raw.fieldType === 'Ch') return [toChoice(raw, base)];
    const widget = raw.fieldType === 'Tx' ? toText(raw, base) : toButton(raw, base);
    return widget ? [widget] : [];
  });
}
