import { z } from 'zod';
import { GridSchema } from '../grid';
import { ChangeSchema } from './changes';
import { CommandSchema, REJECTIONS } from './commands';
import { GameStateSchema, IdSchema, PointSchema } from './state';

/** Grows whenever old and new versions could no longer understand each other. */
export const PROTOCOL_VERSION = 5;
export const DEFAULT_PORT = 47_800;
export const MAX_PLAYERS = 8;

export const UserSchema = z.object({
  id: IdSchema,
  name: z.string(),
  role: z.enum(['master', 'player']),
});

export const HelloSchema = z.object({
  type: z.literal('hello'),
  version: z.number(),
  code: z.string().max(20),
  name: z.string().trim().min(1).max(40),
  /** Secret that proves a returning player is the same one; the host only ever shows its hash. */
  key: z.string().min(16).max(200),
});
export type Hello = z.infer<typeof HelloSchema>;

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('command'), requestId: IdSchema, command: CommandSchema }),
  z.object({ type: z.literal('undo'), requestId: IdSchema }),
  z.object({ type: z.literal('redo'), requestId: IdSchema }),
  /** A token on its way; shown to others at once, saved only by the command that ends the drag. */
  z.object({
    type: z.literal('drag'),
    tokens: z
      .array(PointSchema.extend({ id: IdSchema }))
      .min(1)
      .max(100),
  }),
  z.object({ type: z.literal('pointer'), point: PointSchema }),
  /** The map of this scene is on the player's screen; null while there is none. */
  z.object({ type: z.literal('loaded'), sceneId: IdSchema.nullable() }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export const REFUSALS = ['wrongCode', 'version', 'full', 'removed', 'replaced', 'ended'] as const;
export type Refusal = (typeof REFUSALS)[number];

export const FAILURES = [...REJECTIONS, 'notSaved', 'nothingToUndo'] as const;
export type Failure = (typeof FAILURES)[number];

export const ServerMessageSchema = z.discriminatedUnion('type', [
  /** Known to the host, but the Master has not let the player in yet. */
  z.object({ type: z.literal('waiting') }),
  z.object({
    type: z.literal('welcome'),
    user: UserSchema,
    state: GameStateSchema,
    /** Lets the player's application download maps and pictures; empty for the Master. */
    assetToken: z.string(),
  }),
  z.object({ type: z.literal('refused'), reason: z.enum(REFUSALS) }),
  z.object({ type: z.literal('changes'), changes: z.array(ChangeSchema) }),
  z.object({
    type: z.literal('failed'),
    requestId: IdSchema,
    reason: z.enum(FAILURES),
  }),
  z.object({
    type: z.literal('drag'),
    userId: IdSchema,
    tokens: z.array(PointSchema.extend({ id: IdSchema })),
  }),
  z.object({
    type: z.literal('pointer'),
    name: z.string(),
    color: GridSchema.shape.color,
    point: PointSchema,
  }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
