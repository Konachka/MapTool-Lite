import { z } from 'zod';
import { GridSchema } from '../grid';
import { CharacterSheetSchema } from '../rules/character';
import { CONDITIONS } from '../rules/conditions';
import { DiceSkinSchema } from '../rules/dice-skin';
import { ROLL_MODES } from '../rules/dice';
import {
  AreaSchema,
  BattleSchema,
  CharacterSchema,
  CreatureSchema,
  DrawingSchema,
  FogShapeSchema,
  HandoutSchema,
  IdSchema,
  MOST_ROUNDS,
  PointSchema,
  SceneSchema,
  TokenSchema,
} from './state';

const MAX_BATCH = 500;
const Name = z.string().max(200);
const Ids = z.array(IdSchema).min(1).max(MAX_BATCH);

const ScenePatch = SceneSchema.pick({ name: true, fogEnabled: true, playersCanMove: true })
  .extend({ grid: GridSchema })
  .partial();
export const TokenPatchSchema = TokenSchema.omit({
  id: true,
  sceneId: true,
  x: true,
  y: true,
  creatureId: true,
})
  // Without their defaults, or a patch that does not mention them would switch them off.
  .extend({ offGrid: z.boolean(), flying: z.boolean() })
  .partial();
export type TokenPatch = Readonly<z.infer<typeof TokenPatchSchema>>;

/** Everything anyone can ask the game to do. Ids of new entities are made by whoever asks. */
export const CommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('campaign.rename'), name: Name.min(1) }),
  z.object({ type: z.literal('campaign.curtain'), closed: z.boolean() }),

  z.object({
    type: z.literal('scene.create'),
    scene: SceneSchema.omit({ order: true }),
  }),
  z.object({ type: z.literal('scene.update'), id: IdSchema, patch: ScenePatch }),
  z.object({ type: z.literal('scene.delete'), id: IdSchema }),
  z.object({ type: z.literal('scene.activate'), id: IdSchema }),

  z.object({
    type: z.literal('token.create'),
    /** Joins the library of the campaign together with its first token. */
    creature: CreatureSchema.optional(),
    tokens: z
      .array(TokenSchema.omit({ order: true }))
      .min(1)
      .max(MAX_BATCH),
  }),
  z.object({ type: z.literal('token.update'), ids: Ids, patch: TokenPatchSchema }),
  z.object({
    type: z.literal('token.move'),
    moves: z
      .array(PointSchema.extend({ id: IdSchema }))
      .min(1)
      .max(MAX_BATCH),
  }),
  z.object({ type: z.literal('token.raise'), ids: Ids, to: z.enum(['front', 'back']) }),
  z.object({ type: z.literal('token.delete'), ids: Ids }),

  z.object({
    type: z.literal('fog.draw'),
    id: IdSchema,
    sceneId: IdSchema,
    shape: FogShapeSchema,
  }),
  z.object({
    type: z.literal('fog.reset'),
    sceneId: IdSchema,
    to: z.enum(['covered', 'revealed']),
  }),

  z.object({
    type: z.literal('drawing.add'),
    drawing: DrawingSchema.omit({ authorId: true, order: true }),
  }),
  z.object({ type: z.literal('drawing.erase'), ids: Ids }),
  z.object({ type: z.literal('drawing.clear'), sceneId: IdSchema }),

  z.object({
    type: z.literal('area.add'),
    area: AreaSchema.omit({ authorId: true, order: true }),
  }),
  AreaSchema.pick({ id: true, x: true, y: true, angle: true }).extend({
    type: z.literal('area.move'),
  }),
  z.object({ type: z.literal('area.remove'), ids: Ids }),

  z.object({
    type: z.literal('handout.add'),
    handout: HandoutSchema.pick({ id: true, name: true, imageId: true }),
  }),
  z.object({ type: z.literal('handout.rename'), id: IdSchema, name: Name.min(1) }),
  z.object({ type: z.literal('handout.delete'), id: IdSchema }),
  /** Takes the picture off the screens of everyone who is not named. */
  z.object({
    type: z.literal('handout.show'),
    id: IdSchema,
    to: HandoutSchema.shape.shownTo,
  }),

  z.object({ type: z.literal('character.create'), character: CharacterSchema }),
  z.object({
    type: z.literal('character.update'),
    id: IdSchema,
    patch: CharacterSheetSchema.partial(),
  }),
  z.object({
    type: z.literal('character.assign'),
    id: IdSchema,
    ownerId: IdSchema.nullable(),
  }),
  z.object({
    type: z.literal('character.portrait'),
    id: IdSchema,
    portraitId: CharacterSchema.shape.portraitId,
  }),
  z.object({ type: z.literal('character.delete'), id: IdSchema }),

  z.object({ type: z.literal('creature.save'), creature: CreatureSchema }),
  z.object({ type: z.literal('creature.delete'), id: IdSchema }),

  /** Starts a battle when there is none on the open map. */
  z.object({ type: z.literal('battle.join'), tokenIds: Ids }),
  z.object({ type: z.literal('battle.leave'), tokenIds: Ids }),
  z.object({
    type: z.literal('battle.roll'),
    /** Of the roll that goes to the journal. */
    id: IdSchema,
    tokenId: IdSchema,
    label: Name,
    mode: z.enum(ROLL_MODES),
    skin: DiceSkinSchema.nullable().optional(),
  }),
  z.object({
    type: z.literal('battle.setInitiative'),
    tokenId: IdSchema,
    initiative: BattleSchema.shape.entries.element.shape.initiative,
  }),
  z.object({ type: z.literal('battle.next') }),
  /** Names the token, so that a second click does not end the turn of the next one. */
  z.object({ type: z.literal('battle.finish'), tokenId: IdSchema }),
  z.object({ type: z.literal('battle.turn'), tokenId: IdSchema }),
  z.object({
    type: z.literal('battle.effect'),
    tokenId: IdSchema,
    condition: z.enum(CONDITIONS),
    rounds: z.int().min(1).max(MOST_ROUNDS),
  }),
  z.object({ type: z.literal('battle.end') }),

  z.object({
    type: z.literal('dice.roll'),
    id: IdSchema,
    formula: Name,
    label: Name,
    mode: z.enum(ROLL_MODES),
    hidden: z.boolean(),
    skin: DiceSkinSchema.nullable().optional(),
  }),

  z.object({ type: z.literal('player.accept'), id: IdSchema }),
  z.object({ type: z.literal('player.remove'), id: IdSchema }),
]);

export type Command = Readonly<z.infer<typeof CommandSchema>>;
export type CommandType = Command['type'];
export type CommandOf<TType extends CommandType> = Extract<Command, { type: TType }>;

export const REJECTIONS = ['forbidden', 'missing', 'duplicate', 'badFormula', 'conflict'] as const;
export type Rejection = (typeof REJECTIONS)[number];
