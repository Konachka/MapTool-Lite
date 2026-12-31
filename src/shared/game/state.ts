import { z } from 'zod';
import { GridSchema } from '../grid';
import { MapIdSchema, MAX_MAP_SIDE } from '../maps';
import { ABILITIES } from '../rules/abilities';
import { CharacterSheetSchema, HitPointsSchema } from '../rules/character';
import { CONDITIONS, CREATURE_SIZES, type CreatureSize } from '../rules/conditions';
import { DiceSkinSchema } from '../rules/dice-skin';
import { DIE_SIDES, ROLL_MODES } from '../rules/dice';

export const IdSchema = z.string().min(1).max(100);
export const ImageIdSchema = MapIdSchema;
const Name = z.string().max(200);
/** Tokens may stand a little outside the map, but not infinitely far. */
const Coordinate = z
  .number()
  .min(-MAX_MAP_SIDE)
  .max(2 * MAX_MAP_SIDE);
// CREATURE_SIZES comes from Object.keys(), so its non-emptiness has to be stated.
const Size = z.enum(CREATURE_SIZES as readonly [CreatureSize, ...CreatureSize[]]);
const Shape = z.enum(['circle', 'square']);
const HexColor = GridSchema.shape.color;

export const PointSchema = z.object({ x: Coordinate, y: Coordinate });

export const CampaignSchema = z.object({
  id: IdSchema,
  name: Name,
  activeSceneId: IdSchema.nullable(),
  /** While true, players see nothing at all, whichever map is open. */
  curtain: z.boolean().default(false),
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
  shape: Shape,
  frameColor: HexColor,
  /** Centre of the token in world units. */
  x: Coordinate,
  y: Coordinate,
  size: Size,
  /** Degrees, clockwise. */
  rotation: z.number().min(0).lt(360),
  /** The player who controls the token; null for the Master's own. */
  ownerId: IdSchema.nullable(),
  /** Hit points then live on the character and are the same in both places. */
  characterId: IdSchema.nullable(),
  /** Where its armour class and attacks are written; never sent to players. */
  creatureId: IdSchema.nullable().default(null),
  hitPoints: HitPointsSchema.nullable(),
  conditions: z.array(z.enum(CONDITIONS)),
  hidden: z.boolean(),
  locked: z.boolean(),
  /** Stands wherever it is put instead of in a cell. */
  offGrid: z.boolean().default(false),
  /** Shown with wings, above the ground. */
  flying: z.boolean().default(false),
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

export const DRAWING_LIMITS = { points: 2000, perScene: 1000 } as const;

/** One line of the pen. */
export const DrawingSchema = z.object({
  id: IdSchema,
  sceneId: IdSchema,
  authorId: IdSchema,
  color: HexColor,
  width: z.number().positive().max(MAX_MAP_SIDE),
  points: z.array(PointSchema).min(1).max(DRAWING_LIMITS.points),
  order: z.number(),
});

export const AREA_SHAPES = ['circle', 'cone', 'line', 'cube'] as const;
export const AREA_LIMITS = {
  /** Feet. */
  length: { min: 5, max: 500, step: 5 },
  width: { min: 5, max: 100, step: 5 },
  perScene: 100,
} as const;
const { length: AreaLength, width: AreaWidth } = AREA_LIMITS;

/** What a spell covers on the map. */
export const AreaSchema = PointSchema.extend({
  id: IdSchema,
  sceneId: IdSchema,
  authorId: IdSchema,
  shape: z.enum(AREA_SHAPES),
  /** Where a cone or a line points: degrees, clockwise from the right. */
  angle: z.number().min(0).lt(360),
  /** Radius of a circle, side of a cube, otherwise the reach. Feet. */
  length: z.number().min(AreaLength.min).max(AreaLength.max),
  /** Of a line; the others do not use it. Feet. */
  width: z.number().min(AreaWidth.min).max(AreaWidth.max),
  color: HexColor,
  order: z.number(),
});

/** A picture the Master keeps at hand to show to the players. */
export const HandoutSchema = z.object({
  id: IdSchema,
  name: Name,
  imageId: ImageIdSchema,
  order: z.number(),
  /** The players who have it on their screens. */
  shownTo: z.array(IdSchema).max(100),
  /** Milliseconds since 1970: one closed by a player opens again when it is shown again. */
  shownAt: z.number(),
});

export const CharacterSchema = z.object({
  id: IdSchema,
  ownerId: IdSchema.nullable(),
  portraitId: ImageIdSchema.nullable(),
  sheet: CharacterSheetSchema,
});

export const CREATURE_LIMITS = { attacks: 30, notes: 20_000, hitPoints: 10_000 } as const;

/** A monster or other stranger from the Master's library; tokens on the map are made from it. */
export const CreatureSchema = z.object({
  id: IdSchema,
  name: Name,
  kind: Name,
  imageId: ImageIdSchema.nullable(),
  shape: Shape,
  frameColor: HexColor,
  size: Size,
  challenge: z.string().max(20),
  armorClass: z.int().min(0).max(100),
  hitPoints: z.int().min(1).max(CREATURE_LIMITS.hitPoints),
  hitDice: Name,
  speed: Name,
  abilities: z.record(z.enum(ABILITIES), z.int().min(1).max(99)),
  attacks: z
    .array(
      z.object({
        name: Name,
        bonus: z.int().min(-100).max(100),
        /** Free text such as "1к8+3 колющий, 2к8 яд"; the dice of each part can be rolled. */
        damage: Name,
      }),
    )
    .max(CREATURE_LIMITS.attacks),
  notes: z.string().max(CREATURE_LIMITS.notes),
});

export const MOST_ROUNDS = 100;

/** Who fights and whose turn it is. A campaign has one battle at a time. */
export const BattleSchema = z.object({
  sceneId: IdSchema,
  /** Zero until the first turn begins. */
  round: z.int().min(0),
  turnId: IdSchema.nullable(),
  /** In the order of their turns. */
  entries: z
    .array(
      z.object({
        tokenId: IdSchema,
        /** Null while the player has not rolled yet. */
        initiative: z.int().min(-100).max(200).nullable(),
        /** Conditions that go away by themselves when that many own turns have begun. */
        effects: z
          .array(
            z.object({ condition: z.enum(CONDITIONS), rounds: z.int().min(1).max(MOST_ROUNDS) }),
          )
          .max(CONDITIONS.length),
      }),
    )
    .max(500),
});

export const PlayerSchema = z.object({
  id: IdSchema,
  name: Name,
  color: HexColor,
  accepted: z.boolean(),
  online: z.boolean(),
  /** The scene whose map is on their screen, so that the Master knows whom to wait for. */
  loadedSceneId: IdSchema.nullable().default(null),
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
  skin: DiceSkinSchema.nullable().default(null),
  /** Only the Master sees it. */
  hidden: z.boolean(),
});

export const TABLE_SCHEMAS = {
  campaign: CampaignSchema,
  scenes: SceneSchema,
  tokens: TokenSchema,
  fog: FogSchema,
  drawings: DrawingSchema,
  areas: AreaSchema,
  handouts: HandoutSchema,
  characters: CharacterSchema,
  creatures: CreatureSchema,
  battle: BattleSchema,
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
export type Drawing = Entity<'drawings'>;
export type Area = Entity<'areas'>;
export type Handout = Entity<'handouts'>;
export type Character = Entity<'characters'>;
export type Creature = Entity<'creatures'>;
export type Battle = Entity<'battle'>;
export type Combatant = Battle['entries'][number];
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
  // Campaigns saved by older versions have none of these.
  drawings: z.record(IdSchema, DrawingSchema).default({}),
  areas: z.record(IdSchema, AreaSchema).default({}),
  handouts: z.record(IdSchema, HandoutSchema).default({}),
  creatures: z.record(IdSchema, CreatureSchema).default({}),
  battle: z.record(IdSchema, BattleSchema).default({}),
  players: z.record(IdSchema, PlayerSchema),
  rolls: z.record(IdSchema, RollSchema),
}) satisfies z.ZodType<GameState>;

/** The campaign table has a single row; its key does not depend on the campaign's own id. */
export const CAMPAIGN_KEY = 'campaign';
export const BATTLE_KEY = 'battle';

/** The scene of a token that a player knows of, but whose place must not be told. */
export const UNKNOWN_PLACE = 'unknown-place';

export const createGameState = (id: string, name: string): GameState => ({
  campaign: { [CAMPAIGN_KEY]: { id, name, activeSceneId: null, curtain: false } },
  scenes: {},
  tokens: {},
  fog: {},
  drawings: {},
  areas: {},
  handouts: {},
  characters: {},
  creatures: {},
  battle: {},
  players: {},
  rolls: {},
});

export const activeScene = (state: GameState): Scene | undefined => {
  const id = state.campaign[CAMPAIGN_KEY]?.activeSceneId;
  return id ? state.scenes[id] : undefined;
};

/** The battle on the open map, if there is one. */
export const activeBattle = (state: GameState): Battle | undefined => {
  const battle = state.battle[BATTLE_KEY];
  return battle && battle.sceneId === activeScene(state)?.id ? battle : undefined;
};

/** Hit points of the linked character when there is one, otherwise the token's own. */
export const tokenHitPoints = (state: GameState, token: Token): Token['hitPoints'] => {
  const character = token.characterId ? state.characters[token.characterId] : undefined;
  return character ? character.sheet.hitPoints : token.hitPoints;
};
