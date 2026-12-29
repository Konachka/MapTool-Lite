import { z } from 'zod';
import { DEFAULT_LANGUAGE, LANGUAGES } from './i18n';

export const SettingsSchema = z.object({
  language: z.enum(LANGUAGES).default(DEFAULT_LANGUAGE),
});

export type Settings = Readonly<z.infer<typeof SettingsSchema>>;

export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({});
