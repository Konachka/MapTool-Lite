import { z } from 'zod';
import { GridSchema } from '../grid';
import { MapIdSchema, MAX_MAP_SIDE } from '../maps';
import { CharacterSheetSchema, HitPointsSchema } from '../rules/character';
import { CONDITIONS, CREATURE_SIZES, type CreatureSize } from '../rules/conditions';
import { DIE_SIDES, ROLL_MODES } from '../rules/dice';

export const IdSchema = z.string().min(1).max(100);
export const ImageIdSchema = MapIdSchema;
const Name = z.string().max(200);
/** Tokens may stand a little outside the map, but not infinitely far. */
const Coordinate = z
  .number()
  .min(-MAX_MAP_SIDE)
  .max(2 * MAX_MAP_SIDE);
const HexColor = GridSchema.shape.color;

export const PointSchema = z.object({ x: Coordinate, y: Coordinate });

export const CampaignSchema = z.object({
  id: IdSchema,
  name: Name,
  activeSceneId: IdSchema.nullable(),
});

export const SceneSchema = z.object({
  id: IdSchema,
  name: Name,
  mapId: MapIdSchema,
  width: z.int().positive().max(MAX_MAP_SIDE),
  height: z.int().positive().max(MAX_MAP_SIDE),
  grid: GridSchema,
  fogEnabled: z.boolean(),
  /** While false, players can look but not move their tokens. */
  playersCanMove: z.boolean(),
  order: z.number(),
});

export const TokenSchema = z.object({
  id: IdSchema,
  sceneId: IdSchema,
  name: Name,
  imageId: ImageIdSchema.nullable(),
  shape: z.enum(['circle', 'square']),
  frameColor: HexColor,
  /** Centre of the token in world units. */
  x: Coordinate,
  y: Coordinate,
  // CREATURE_SIZES comes from Object.keys(), so its non-emptiness has to be stated.
  size: z.enum(CREATURE_SIZES as readonly [CreatureSize, ...CreatureSize[]]),
  /** Degrees, clockwise. */
  rotation: z.number().min(0).lt(360),
  /** The player who controls the token; null for the Master's own. */
  ownerId: IdSchema.nullable(),
  /** Hit points then live on the character and are the same in both places. */
  characterId: IdSchema.nullable(),
  hitPoints: HitPointsSchema.nullable(),
  conditions: z.array(z.enum(CONDITIONS)),
  hidden: z.boolean(),
  locked: z.boolean(),
  /** Higher ones are drawn on top. */
  order: z.number(),
  /** Never sent to players. */
  notes: z.string().max(10_000),
});

const FogOperation = z.enum(['reveal', 'hide']);
const MAX_BRUSH_POINTS = 2000;
export const FogShapeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('rectangle'),
    operation: FogOperation,
    from: PointSchema,
    to: PointSchema,
  }),
  z.object({
    kind: z.literal('brush'),
    operation: FogOperation,
    radius: z.number().positive().max(MAX_MAP_SIDE),
    points: z.array(PointSchema).min(1).max(MAX_BRUSH_POINTS),
  }),
]);

/** Strokes of the fog brush; where several overlap, the one with the highest order wins. */
export const FogSchema = z.object({
  id: IdSchema,
  sceneId: IdSchema,
  order: z.number(),
  shape: FogShapeSchema,
});

export const CharacterSchema = z.object({
  id: IdSchema,
  ownerId: IdSchema.nullable(),
  portraitId: ImageIdSchema.nullable(),
  sheet: CharacterSheetSchema,
});

export const PlayerSchema = z.object({
  id: IdSchema,
  name: Name,
  color: HexColor,
  accepted: z.boolean(),
  online: z.boolean(),
});

export const RollSchema = z.object({
  id: IdSchema,
  /** Milliseconds since 1970; rolls are listed in this order. */
  at: z.number(),
  userId: IdSchema,
  userName: Name,
  label: Name,
  formula: Name,
  mode: z.enum(ROLL_MODES),
  dice: z.array(
    z.object({
      sides: z.literal(DIE_SIDES),
      value: z.int().min(1).max(100),
      sign: z.literal([1, -1]),
      dropped: z.boolean(),
    }),
  ),
  modifier: z.number(),
  total: z.number(),
  /** Only the Master sees it. */
  hidden: z.boolean(),
});

export const TABLE_SCHEMAS = {
  campaign: CampaignSchema,
  scenes: SceneSchema,
  tokens: TokenSchema,
  fog: FogSchema,
  characters: CharacterSchema,
  players: PlayerSchema,
  rolls: RollSchema,
} as const;

export type TableName = keyof typeof TABLE_SCHEMAS;
// Object.keys() widens to string[]; the object literal above has exactly these keys.
export const TABLES = Object.keys(TABLE_SCHEMAS) as readonly TableName[];

export type Entity<TTable extends TableName = TableName> = Readonly<
  z.infer<(typeof TABLE_SCHEMAS)[TTable]>
>;
export type Campaign = Entity<'campaign'>;
export type Scene = Entity<'scenes'>;
export type Token = Entity<'tokens'>;
export type FogShape = z.infer<typeof FogShapeSchema>;
export type FogStroke = Entity<'fog'>;
export type Character = Entity<'characters'>;
export type Player = Entity<'players'>;
export type Roll = Entity<'rolls'>;

/** The whole game as flat tables of entities, each immutable and replaced as a unit. */
export type GameState = {
  readonly [TTable in TableName]: Readonly<Record<string, Entity<TTable>>>;
};

export const GameStateSchema = z.object({
  campaign: z.record(IdSchema, CampaignSchema),
  scenes: z.record(IdSchema, SceneSchema),
  tokens: z.record(IdSchema, TokenSchema),
  fog: z.record(IdSchema, FogSchema),
  characters: z.record(IdSchema, CharacterSchema),
  players: z.record(IdSchema, PlayerSchema),
  rolls: z.record(IdSchema, RollSchema),
}) satisfies z.ZodType<GameState>;

/** The campaign table has a single row; its key does not depend on the campaign's own id. */
export const CAMPAIGN_KEY = 'campaign';

export const createGameState = (id: string, name: string): GameState => ({
  campaign: { [CAMPAIGN_KEY]: { id, name, activeSceneId: null } },
  scenes: {},
  tokens: {},
  fog: {},
  characters: {},
  players: {},
  rolls: {},
});

export const activeScene = (state: GameState): Scene | undefined => {
  const id = state.campaign[CAMPAIGN_KEY]?.activeSceneId;
  return id ? state.scenes[id] : undefined;
};

/** Hit points of the linked character when there is one, otherwise the token's own. */
export const tokenHitPoints = (state: GameState, token: Token): Token['hitPoints'] => {
  const character = token.characterId ? state.characters[token.characterId] : undefined;
  return character ? character.sheet.hitPoints : token.hitPoints;
};
