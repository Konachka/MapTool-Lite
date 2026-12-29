import { z } from 'zod';

// Our content security policy forbids generated code, so zod must not even probe for it.
// Imported first in main.tsx: the setting only counts before the first schema is used.
z.config({ jitless: true });
