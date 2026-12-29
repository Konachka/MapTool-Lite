export type PdfErrorCode =
  'password' | 'damaged' | 'unreadable' | 'locked' | 'notWritable' | 'characters' | 'saveFailed';

export class PdfNotesError extends Error {
  override readonly name = 'PdfNotesError';

  constructor(
    readonly code: PdfErrorCode,
    /** Shown to the user inside the message, for example the characters that cannot be saved. */
    readonly detail = '',
    options?: ErrorOptions,
  ) {
    super(detail ? `${code}: ${detail}` : code, options);
  }
}

/** Wraps anything unexpected into the given code, keeping the original as the cause. */
export const toPdfNotesError = (error: unknown, fallback: PdfErrorCode): PdfNotesError =>
  error instanceof PdfNotesError ? error : new PdfNotesError(fallback, '', { cause: error });
