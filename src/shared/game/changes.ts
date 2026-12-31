import { z } from 'zod';
import {
  IdSchema,
  TABLE_SCHEMAS,
  TABLES,
  type Entity,
  type GameState,
  type TableName,
} from './state';

/** Replaces one entity; `null` removes it. The only thing that ever modifies a game. */
export type Change = {
  readonly [TTable in TableName]: {
    readonly table: TTable;
    readonly id: string;
    readonly value: Entity<TTable> | null;
  };
}[TableName];

export const ChangeSchema = z.discriminatedUnion('table', [
  z.object({
    table: z.literal('campaign'),
    id: IdSchema,
    value: TABLE_SCHEMAS.campaign.nullable(),
  }),
  z.object({
    table: z.literal('scenes'),
    id: IdSchema,
    value: TABLE_SCHEMAS.scenes.nullable(),
  }),
  z.object({
    table: z.literal('tokens'),
    id: IdSchema,
    value: TABLE_SCHEMAS.tokens.nullable(),
  }),
  z.object({
    table: z.literal('fog'),
    id: IdSchema,
    value: TABLE_SCHEMAS.fog.nullable(),
  }),
  z.object({
    table: z.literal('drawings'),
    id: IdSchema,
    value: TABLE_SCHEMAS.drawings.nullable(),
  }),
  z.object({
    table: z.literal('areas'),
    id: IdSchema,
    value: TABLE_SCHEMAS.areas.nullable(),
  }),
  z.object({
    table: z.literal('handouts'),
    id: IdSchema,
    value: TABLE_SCHEMAS.handouts.nullable(),
  }),
  z.object({
    table: z.literal('characters'),
    id: IdSchema,
    value: TABLE_SCHEMAS.characters.nullable(),
  }),
  z.object({
    table: z.literal('creatures'),
    id: IdSchema,
    value: TABLE_SCHEMAS.creatures.nullable(),
  }),
  z.object({
    table: z.literal('battle'),
    id: IdSchema,
    value: TABLE_SCHEMAS.battle.nullable(),
  }),
  z.object({
    table: z.literal('players'),
    id: IdSchema,
    value: TABLE_SCHEMAS.players.nullable(),
  }),
  z.object({
    table: z.literal('rolls'),
    id: IdSchema,
    value: TABLE_SCHEMAS.rolls.nullable(),
  }),
]) satisfies z.ZodType<Change>;

const applyChange = (state: GameState, { table, id, value }: Change): GameState => {
  const others = Object.entries(state[table]).filter(([key]) => key !== id);
  return {
    ...state,
    [table]: value ? { ...state[table], [id]: value } : Object.fromEntries(others),
  };
};

export const applyChanges = (state: GameState, changes: readonly Change[]): GameState =>
  changes.reduce(applyChange, state);

/** The table and value of a change always match, which TypeScript cannot follow through a lookup. */
const asChange = (table: TableName, id: string, value: Entity | null): Change =>
  ({ table, id, value }) as Change;

/** Changes that restore `state` after `changes` were applied to it. */
export const invertChanges = (state: GameState, changes: readonly Change[]): readonly Change[] => {
  const first = new Map(
    changes.toReversed().map((change) => [`${change.table}/${change.id}`, change]),
  );
  return [...first.values()].map(({ table, id }) => asChange(table, id, state[table][id] ?? null));
};

const isSame = (a: Entity | undefined, b: Entity | undefined): boolean =>
  a === b || (Boolean(a) && Boolean(b) && JSON.stringify(a) === JSON.stringify(b));

/** The changes that turn one state into another. */
export const diffStates = (before: GameState, after: GameState): readonly Change[] =>
  TABLES.flatMap((table) => {
    const [old, current] = [before[table], after[table]];
    if (old === current) return [];
    const ids = new Set([...Object.keys(old), ...Object.keys(current)]);
    return [...ids]
      .filter((id) => !isSame(old[id], current[id]))
      .map((id) => asChange(table, id, current[id] ?? null));
  });
