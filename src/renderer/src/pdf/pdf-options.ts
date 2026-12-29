/** Nothing is drawn, so pdf.js needs no fonts, images or WebAssembly, all of which the CSP limits. */
export const PDF_OPTIONS = {
  // The only way to learn the name of a font, and so whether it is bold.
  fontExtraProperties: true,
  disableFontFace: true,
  useSystemFonts: false,
  useWasm: false,
  useWorkerFetch: false,
  enableXfa: false,
  verbosity: 0,
} as const;
