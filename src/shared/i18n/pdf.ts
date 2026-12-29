export const pdfRu = { 'pdf.title': 'Документ PDF' } as const;

export const pdfEn = { 'pdf.title': 'PDF document' } as const satisfies Record<
  keyof typeof pdfRu,
  string
>;
