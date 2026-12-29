export const sheetRu = { 'sheet.title': 'Лист персонажа' } as const;

export const sheetEn = { 'sheet.title': 'Character sheet' } as const satisfies Record<
  keyof typeof sheetRu,
  string
>;
