import { z } from 'zod';
import { DEFAULT_LANGUAGE, LANGUAGES } from './locale';

export const SettingsSchema = z.object({
  language: z.enum(LANGUAGES).default(DEFAULT_LANGUAGE),
  playerName: z.string().max(40).default(''),
  /** Where the player joined last time, offered again on the join screen. */
  lastAddress: z.string().max(100).default(''),
  lastCode: z.string().max(20).default(''),
  /** Off for slow computers and for people who find moving dice tiring. */
  diceAnimation: z.boolean().default(true),
});

export type Settings = Readonly<z.infer<typeof SettingsSchema>>;

export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({});
