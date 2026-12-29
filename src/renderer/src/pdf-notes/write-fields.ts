import {
  PDFCheckBox,
  PDFDict,
  PDFDropdown,
  PDFHexString,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFTextField,
  rgb,
  setFillingColor,
  setFontAndSize,
  type PDFDocument,
  type PDFField,
  type PDFFont,
  type PDFForm,
  type RGB,
} from 'pdf-lib';
import { isSideways, toRotation } from './geometry';
import type { FieldEdit } from './notes';
import { autoFontSize } from './text-layout';

const HEX = 16;
const MAX_CHANNEL = 255;
const OFF = PDFName.of('Off');
const VALUE = PDFName.of('V');
const RESOURCES = PDFName.of('DR');
const PASSWORD_MARK = '•';

/** Expects `#rrggbb`. */
export function toPdfColor(color: string): RGB {
  const channel = (start: number): number =>
    Number.parseInt(color.slice(start, start + 2), HEX) / MAX_CHANNEL;
  return rgb(channel(1), channel(3), channel(5));
}

type Widget = ReturnType<PDFField['acroField']['getWidgets']>[number];
type TextLikeField = PDFTextField | PDFDropdown | PDFOptionList;

/** The same identifier pdf.js gives to a widget. */
function idOf(document: PDFDocument, widget: Widget): string | undefined {
  const ref = document.context.getObjectRef(widget.dict);
  if (!ref) return undefined;
  const { objectNumber, generationNumber } = ref;
  return generationNumber === 0 ? `${objectNumber}R` : `${objectNumber}R${generationNumber}`;
}

function widgetFontSize(
  field: TextLikeField,
  widget: Widget,
  shownText: string,
  font: PDFFont,
): number {
  if (field instanceof PDFTextField && field.isCombed()) return 0;
  const { width, height } = widget.getRectangle();
  const turn = toRotation(widget.getAppearanceCharacteristics()?.getRotation() ?? 0);
  const size = isSideways(turn) ? { width: height, height: width } : { width, height };
  const multiline =
    field instanceof PDFOptionList || (field instanceof PDFTextField && field.isMultiline());
  return autoFontSize({ text: shownText, ...size, multiline }, (line, fontSize) =>
    font.widthOfTextAtSize(line, fontSize),
  );
}

/**
 * Draws the new value into the widgets. pdf-lib takes the font size from the field's default
 * appearance, and its own automatic size would blow a short text up to the whole box.
 */
function drawValue(field: TextLikeField, edit: FieldEdit, text: string, font: PDFFont): void {
  const color = setFillingColor(toPdfColor(edit.color)).toString();
  const appearance = (size: number): string =>
    `${color}\n${setFontAndSize(font.name, size).toString()}`;
  const widgets = field.acroField.getWidgets();
  for (const widget of widgets) {
    const size = edit.fontSize || widgetFontSize(field, widget, text, font);
    widget.setDefaultAppearance(appearance(size));
  }
  field.updateAppearances(font);
  // Keeps "automatic" automatic for whoever edits the saved file next.
  for (const widget of widgets) widget.setDefaultAppearance(appearance(edit.fontSize));
}

function writeText(field: PDFTextField, edit: FieldEdit, text: string, font: PDFFont): void {
  const isPassword = field.isPassword();
  const shown = isPassword ? PASSWORD_MARK.repeat(text.length) : text;
  field.setText(shown);
  drawValue(field, edit, shown, font);
  if (isPassword) field.setText(text);
}

function writeChoice(
  field: PDFDropdown | PDFOptionList,
  edit: FieldEdit,
  values: readonly string[],
  font: PDFFont,
): void {
  const { acroField } = field;
  const options = acroField.getOptions().map(({ value, display }) => ({
    value: value.decodeText(),
    label: display.decodeText(),
  }));
  const labels = values.map(
    (value) => options.find((option) => option.value === value)?.label ?? value,
  );
  if (labels.length > 0) field.select(labels);
  else field.clear();
  const shown = field instanceof PDFOptionList ? options.map(({ label }) => label) : labels;
  drawValue(field, edit, shown.join('\n'), font);
  // pdf-lib stores the labels, while the format wants the export values behind them.
  const stored = values.map((value) => PDFHexString.fromText(value));
  const [only] = stored;
  if (only)
    acroField.dict.set(VALUE, stored.length === 1 ? only : acroField.dict.context.obj(stored));
}

/** Boxes of one field may stand for different values, so the pressed one decides, not the first. */
function writeButton(
  field: PDFCheckBox | PDFRadioGroup,
  pressed: Widget,
  state: string | undefined,
): void {
  const { acroField } = field;
  if (state !== undefined && !pressed.getOnValue() && field instanceof PDFCheckBox) {
    // Such a box has no picture for its pressed state, so one has to be drawn first.
    field.defaultUpdateAppearances();
  }
  const value = state === undefined ? OFF : (pressed.getOnValue() ?? OFF);
  acroField.dict.set(VALUE, value);
  for (const widget of acroField.getWidgets()) {
    widget.setAppearanceState(widget.getOnValue() === value ? value : OFF);
  }
}

function writeField(field: PDFField, widget: Widget, edit: FieldEdit, font: PDFFont): boolean {
  const { value } = edit;
  if (value.kind === 'text' && field instanceof PDFTextField) {
    writeText(field, edit, value.text, font);
    return true;
  }
  const isChoice = field instanceof PDFDropdown || field instanceof PDFOptionList;
  if (value.kind === 'choice' && isChoice) {
    writeChoice(field, edit, value.values, font);
    return true;
  }
  const isButton = field instanceof PDFCheckBox || field instanceof PDFRadioGroup;
  if (value.kind === 'button' && isButton) {
    writeButton(field, widget, value.state);
    return true;
  }
  return false;
}

/** Programs that redraw fields themselves look the font up in the resources of the whole form. */
function shareFont(form: PDFForm, font: PDFFont): void {
  const { dict } = form.acroForm;
  const child = (parent: PDFDict, name: PDFName): PDFDict => {
    const existing = parent.lookup(name);
    if (existing instanceof PDFDict) return existing;
    const created = parent.context.obj({});
    parent.set(name, created);
    return created;
  };
  child(child(dict, RESOURCES), PDFName.Font).set(PDFName.of(font.name), font.ref);
}

/** Returns the names of fields the file does not let us change. */
export function writeFields(
  document: PDFDocument,
  edits: ReadonlyMap<string, FieldEdit>,
  font: PDFFont,
): readonly string[] {
  if (edits.size === 0) return [];
  const form = document.getForm();
  // The XFA copy of a form would override the values written here.
  if (form.hasXFA()) form.deleteXFA();
  const byWidget = new Map(
    form.getFields().flatMap((field) =>
      field.acroField.getWidgets().map((widget) => {
        return [idOf(document, widget), { field, widget }] as const;
      }),
    ),
  );
  shareFont(form, font);
  return [...edits].flatMap(([name, edit]) => {
    const found = byWidget.get(edit.widgetId);
    return found && writeField(found.field, found.widget, edit, font) ? [] : [name];
  });
}
