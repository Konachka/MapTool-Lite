import { z } from 'zod';
import { DEFAULT_LANGUAGE, LANGUAGES } from './locale';
import { DiceSkinSchema } from './rules/dice-skin';

/** Percent. */
export const INTERFACE_SCALE = { min: 80, max: 150, step: 10 } as const;
export const ZOOM_SPEED = { min: 0.5, max: 2, step: 0.25 } as const;
export const TOKEN_NAMES = ['always', 'hover', 'never'] as const;
export const DISTANCE_UNITS = ['feet', 'metres'] as const;

export const MOST_RECENT_GAMES = 5;
export const RecentGameSchema = z.object({
  address: z.string().max(100),
  code: z.string().max(20),
  /** The name of the campaign. */
  title: z.string().max(200),
});
export type RecentGame = Readonly<z.infer<typeof RecentGameSchema>>;

export const SettingsSchema = z.object({
  language: z.enum(LANGUAGES).default(DEFAULT_LANGUAGE),
  playerName: z.string().max(40).default(''),
  /** Where the player joined last time, offered again on the join screen. */
  lastAddress: z.string().max(100).default(''),
  lastCode: z.string().max(20).default(''),
  /** Games this player has got into, the latest first. */
  recentGames: z.array(RecentGameSchema).max(MOST_RECENT_GAMES).default([]),
  /** Off for slow computers and for people who find moving dice tiring. */
  diceAnimation: z.boolean().default(true),
  /** Null: plain dice in the colour of the player. */
  diceSkin: DiceSkinSchema.nullable().default(null),
  interfaceScale: z.number().min(INTERFACE_SCALE.min).max(INTERFACE_SCALE.max).default(100),
  fullscreen: z.boolean().default(false),
  tokenNames: z.enum(TOKEN_NAMES).default('always'),
  /** Icons of conditions below the tokens. */
  tokenConditions: z.boolean().default(true),
  distanceUnit: z.enum(DISTANCE_UNITS).default('feet'),
  /** Multiplies what one notch of the wheel does. */
  zoomSpeed: z.number().min(ZOOM_SPEED.min).max(ZOOM_SPEED.max).default(1),
  /** Centers the map on whoever acts next in a battle. */
  followTurn: z.boolean().default(false),
  /** A sound and a flashing taskbar button when it is your turn or somebody asks to join. */
  attention: z.boolean().default(true),
  /** Coarser pictures for weak computers. */
  economy: z.boolean().default(false),
});

export type Settings = Readonly<z.infer<typeof SettingsSchema>>;

export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({});

/** One entry per address: the code and the campaign there may have changed since. */
export const rememberGame = (games: readonly RecentGame[], game: RecentGame): RecentGame[] =>
  [game, ...games.filter(({ address }) => address !== game.address)].slice(0, MOST_RECENT_GAMES);
