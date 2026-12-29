/** Markup that is safe to insert as it is; plain strings are always escaped. */
export interface Html {
  readonly markup: string;
}

type HtmlValue = string | number | Html | readonly Html[];

const ESCAPES = [
  ['&', '&amp;'],
  ['<', '&lt;'],
  ['>', '&gt;'],
  ['"', '&quot;'],
  ["'", '&#39;'],
] as const;

export const escapeHtml = (text: string): string =>
  ESCAPES.reduce((escaped, [character, entity]) => escaped.replaceAll(character, entity), text);

const toMarkup = (value: HtmlValue): string => {
  if (typeof value === 'string') return escapeHtml(value);
  if (typeof value === 'number') return String(value);
  return 'markup' in value ? value.markup : value.map(({ markup }) => markup).join('');
};

export const html = (strings: TemplateStringsArray, ...values: readonly HtmlValue[]): Html => ({
  markup: strings.reduce(
    (markup, part, index) => markup + toMarkup(values[index - 1] ?? '') + part,
  ),
});
