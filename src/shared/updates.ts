/** Where the application is with replacing itself by a newer version. */
export type UpdateStatus =
  | { readonly status: 'idle' }
  /** Started from its source code or on a system there are no installers for. */
  | { readonly status: 'unsupported' }
  | { readonly status: 'checking' }
  | { readonly status: 'latest' }
  | { readonly status: 'available'; readonly version: string }
  | { readonly status: 'downloading'; readonly version: string; readonly fraction: number }
  /** Downloaded and checked; the next step closes the application. */
  | { readonly status: 'ready'; readonly version: string }
  | { readonly status: 'failed'; readonly during: 'check' | 'download' };
