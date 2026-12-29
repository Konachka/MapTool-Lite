import { parseDice, rollDice, type RandomDie } from '../rules/dice';
import type { Change } from './changes';
import type { Command, CommandOf, CommandType, Rejection, TokenPatch } from './commands';
import { sceneFog, wholeMap } from './fog';
import {
  activeScene,
  CAMPAIGN_KEY,
  type Character,
  type GameState,
  type Scene,
  type Token,
} from './state';

export interface User {
  readonly id: string;
  readonly name: string;
  readonly role: 'master' | 'player';
}

/** What the rules cannot decide alone; the host supplies it, so a client cannot cheat. */
export interface Environment {
  readonly now: () => number;
  readonly random: RandomDie;
  readonly newId: () => string;
}

export type CommandOutcome =
  | { readonly accepted: true; readonly changes: readonly Change[]; readonly undoable: boolean }
  | { readonly accepted: false; readonly reason: Rejection };

interface Context {
  readonly state: GameState;
  readonly user: User;
  readonly environment: Environment;
}

type Handler<TType extends CommandType> = (
  command: CommandOf<TType>,
  context: Context,
) => readonly Change[] | Rejection;

const KEPT_ROLLS = 200;

const isMaster = ({ user }: Context): boolean => user.role === 'master';

const highestOrder = (entities: readonly { readonly order: number }[]): number =>
  Math.max(0, ...entities.map(({ order }) => order));

const remove = (table: Change['table'], ids: readonly string[]): readonly Change[] =>
  ids.map((id) => ({ table, id, value: null }));

const tokensOf = (state: GameState, sceneId: string): readonly Token[] =>
  Object.values(state.tokens).filter((token) => token.sceneId === sceneId);

/** The tokens, or undefined if any is missing: a batch either happens whole or not at all. */
const findTokens = (state: GameState, ids: readonly string[]): readonly Token[] | undefined => {
  const found = ids.map((id) => state.tokens[id]).filter((token) => token !== undefined);
  return found.length === ids.length ? found : undefined;
};

const setToken = (value: Token): Change => ({ table: 'tokens', id: value.id, value });
const setScene = (value: Scene): Change => ({ table: 'scenes', id: value.id, value });
const setCharacter = (value: Character): Change => ({ table: 'characters', id: value.id, value });

/** What a player may change about a token of their own. */
const PLAYER_TOKEN_FIELDS: readonly (keyof TokenPatch)[] = [
  'imageId',
  'shape',
  'frameColor',
  'rotation',
  'hitPoints',
  'conditions',
];

const isOwnTokenInPlay = ({ state, user }: Context, token: Token): boolean =>
  token.ownerId === user.id && token.sceneId === activeScene(state)?.id && !token.hidden;

const canMove = (context: Context, token: Token): boolean =>
  isMaster(context) ||
  (isOwnTokenInPlay(context, token) &&
    !token.locked &&
    activeScene(context.state)?.playersCanMove === true);

type Present<T> = { readonly [TKey in keyof T]?: Exclude<T[TKey], undefined> };

/** A patch may carry `undefined` for "not mentioned"; spreading it would erase the field. */
const withoutUndefined = <T extends object>(patch: T): Present<T> =>
  // fromEntries() forgets the shape; the entries come from `patch` itself.
  Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as Present<T>;

const updateToken = (context: Context, token: Token, patch: TokenPatch): readonly Change[] => {
  const { state } = context;
  const updated: Token = { ...token, ...withoutUndefined(patch) };
  const character = updated.characterId ? state.characters[updated.characterId] : undefined;
  // A linked token has no hit points of its own: a change to them belongs to the character.
  const hitPoints = patch.hitPoints;
  if (!character || !hitPoints) return [setToken(updated)];
  return [
    setToken({ ...updated, hitPoints: token.hitPoints }),
    setCharacter({ ...character, sheet: { ...character.sheet, hitPoints } }),
  ];
};

const handlers: { readonly [TType in CommandType]: Handler<TType> } = {
  'campaign.rename': ({ name }, { state }) => {
    const campaign = state.campaign[CAMPAIGN_KEY];
    return campaign
      ? [{ table: 'campaign', id: CAMPAIGN_KEY, value: { ...campaign, name } }]
      : 'missing';
  },

  'scene.create': ({ scene }, { state }) => {
    const campaign = state.campaign[CAMPAIGN_KEY];
    if (!campaign) return 'missing';
    if (state.scenes[scene.id]) return 'duplicate';
    const order = highestOrder(Object.values(state.scenes)) + 1;
    return [
      setScene({ ...scene, order }),
      { table: 'campaign', id: CAMPAIGN_KEY, value: { ...campaign, activeSceneId: scene.id } },
    ];
  },
  'scene.update': ({ id, patch }, { state }) => {
    const scene = state.scenes[id];
    return scene ? [setScene({ ...scene, ...withoutUndefined(patch) })] : 'missing';
  },
  'scene.delete': ({ id }, { state }) => {
    const campaign = state.campaign[CAMPAIGN_KEY];
    if (!campaign || !state.scenes[id]) return 'missing';
    const next = Object.values(state.scenes)
      .filter((scene) => scene.id !== id)
      .sort((a, b) => b.order - a.order)[0];
    const activeSceneId =
      campaign.activeSceneId === id ? (next?.id ?? null) : campaign.activeSceneId;
    return [
      ...remove(
        'tokens',
        tokensOf(state, id).map((token) => token.id),
      ),
      ...remove(
        'fog',
        sceneFog(state, id).map((stroke) => stroke.id),
      ),
      { table: 'scenes', id, value: null },
      { table: 'campaign', id: CAMPAIGN_KEY, value: { ...campaign, activeSceneId } },
    ];
  },
  'scene.activate': ({ id }, { state }) => {
    const campaign = state.campaign[CAMPAIGN_KEY];
    return campaign && state.scenes[id]
      ? [{ table: 'campaign', id: CAMPAIGN_KEY, value: { ...campaign, activeSceneId: id } }]
      : 'missing';
  },

  'token.create': ({ tokens }, { state }) => {
    if (tokens.some(({ sceneId }) => !state.scenes[sceneId])) return 'missing';
    if (tokens.some(({ id }) => state.tokens[id])) return 'duplicate';
    const top = highestOrder(Object.values(state.tokens));
    return tokens.map((token, index) => setToken({ ...token, order: top + 1 + index }));
  },
  'token.update': ({ ids, patch }, context) => {
    const tokens = findTokens(context.state, ids);
    if (!tokens) return 'missing';
    const allowed =
      isMaster(context) ||
      (tokens.every((token) => isOwnTokenInPlay(context, token)) &&
        Object.keys(patch).every((field) => PLAYER_TOKEN_FIELDS.some((own) => own === field)));
    return allowed ? tokens.flatMap((token) => updateToken(context, token, patch)) : 'forbidden';
  },
  'token.move': ({ moves }, context) => {
    const tokens = findTokens(
      context.state,
      moves.map(({ id }) => id),
    );
    if (!tokens) return 'missing';
    if (!tokens.every((token) => canMove(context, token))) return 'forbidden';
    const targets = new Map(moves.map((move) => [move.id, move]));
    return tokens.map((token) => {
      const { x, y } = targets.get(token.id) ?? token;
      return setToken({ ...token, x, y });
    });
  },
  'token.raise': ({ ids, to }, { state }) => {
    const tokens = findTokens(state, ids);
    if (!tokens) return 'missing';
    const orders = Object.values(state.tokens).map(({ order }) => order);
    const start = to === 'front' ? Math.max(...orders) + 1 : Math.min(...orders) - tokens.length;
    return tokens
      .toSorted((a, b) => a.order - b.order)
      .map((token, index) => setToken({ ...token, order: start + index }));
  },
  'token.delete': ({ ids }, { state }) =>
    findTokens(state, ids) ? remove('tokens', ids) : 'missing',

  'fog.draw': ({ id, sceneId, shape }, { state }) => {
    if (!state.scenes[sceneId]) return 'missing';
    if (state.fog[id]) return 'duplicate';
    const order = highestOrder(sceneFog(state, sceneId)) + 1;
    return [{ table: 'fog', id, value: { id, sceneId, order, shape } }];
  },
  'fog.reset': ({ sceneId, to }, { state, environment }) => {
    const scene = state.scenes[sceneId];
    if (!scene) return 'missing';
    const cleared = remove(
      'fog',
      sceneFog(state, sceneId).map((stroke) => stroke.id),
    );
    if (to === 'covered') return cleared;
    const id = environment.newId();
    return [
      ...cleared,
      { table: 'fog', id, value: { id, sceneId, order: 1, shape: wholeMap(scene) } },
    ];
  },

  'character.create': ({ character }, context) => {
    if (context.state.characters[character.id]) return 'duplicate';
    if (!isMaster(context) && character.ownerId !== context.user.id) return 'forbidden';
    return [setCharacter(character)];
  },
  'character.update': ({ id, patch }, context) => {
    const character = context.state.characters[id];
    if (!character) return 'missing';
    if (!isMaster(context) && character.ownerId !== context.user.id) return 'forbidden';
    return [
      setCharacter({ ...character, sheet: { ...character.sheet, ...withoutUndefined(patch) } }),
    ];
  },
  'character.assign': ({ id, ownerId }, { state }) => {
    const character = state.characters[id];
    if (!character || (ownerId && !state.players[ownerId])) return 'missing';
    const linked = Object.values(state.tokens).filter((token) => token.characterId === id);
    return [
      setCharacter({ ...character, ownerId }),
      ...linked.map((token) => setToken({ ...token, ownerId })),
    ];
  },
  'character.portrait': ({ id, portraitId }, context) => {
    const character = context.state.characters[id];
    if (!character) return 'missing';
    if (!isMaster(context) && character.ownerId !== context.user.id) return 'forbidden';
    return [setCharacter({ ...character, portraitId })];
  },
  'character.delete': ({ id }, { state }) => {
    const character = state.characters[id];
    if (!character) return 'missing';
    const linked = Object.values(state.tokens).filter((token) => token.characterId === id);
    return [
      { table: 'characters', id, value: null },
      // The tokens stay on the map and keep the hit points they showed.
      ...linked.map((token) =>
        setToken({ ...token, characterId: null, hitPoints: character.sheet.hitPoints }),
      ),
    ];
  },

  'dice.roll': ({ id, formula, label, mode, hidden }, context) => {
    const { state, user, environment } = context;
    const parsed = parseDice(formula);
    if (!parsed) return 'badFormula';
    if (state.rolls[id]) return 'duplicate';
    if (hidden && !isMaster(context)) return 'forbidden';
    const { dice, modifier, total } = rollDice(parsed, mode, environment.random);
    const oldest = Object.values(state.rolls)
      .sort((a, b) => b.at - a.at)
      .slice(KEPT_ROLLS - 1);
    return [
      ...remove(
        'rolls',
        oldest.map((roll) => roll.id),
      ),
      {
        table: 'rolls',
        id,
        value: {
          id,
          at: environment.now(),
          userId: user.id,
          userName: user.name,
          label,
          formula,
          mode,
          dice: [...dice],
          modifier,
          total,
          hidden,
        },
      },
    ];
  },

  'player.accept': ({ id }, { state }) => {
    const player = state.players[id];
    return player ? [{ table: 'players', id, value: { ...player, accepted: true } }] : 'missing';
  },
  'player.remove': ({ id }, { state }) => {
    if (!state.players[id]) return 'missing';
    const tokens = Object.values(state.tokens).filter(({ ownerId }) => ownerId === id);
    const characters = Object.values(state.characters).filter(({ ownerId }) => ownerId === id);
    return [
      { table: 'players', id, value: null },
      ...tokens.map((token) => setToken({ ...token, ownerId: null })),
      ...characters.map((character) => setCharacter({ ...character, ownerId: null })),
    ];
  },
};

/** Commands a player may send at all; their handlers still check whose token or sheet it is. */
const PLAYER_COMMANDS: readonly CommandType[] = [
  'token.move',
  'token.update',
  'character.create',
  'character.update',
  'character.portrait',
  'dice.roll',
];

/** A roll cannot be taken back, and people coming and going is not an edit. */
const PERMANENT_COMMANDS: readonly CommandType[] = [
  'dice.roll',
  'player.accept',
  'player.remove',
  'scene.activate',
];

/** The single way to change a game: checks the right to do it and says what changes. */
export function applyCommand(
  state: GameState,
  command: Command,
  user: User,
  environment: Environment,
): CommandOutcome {
  const context: Context = { state, user, environment };
  if (!isMaster(context) && !PLAYER_COMMANDS.includes(command.type)) {
    return { accepted: false, reason: 'forbidden' };
  }
  // The table above pairs every type with its own handler; a lookup loses that pairing.
  const handle = handlers[command.type] as (
    command: Command,
    context: Context,
  ) => ReturnType<Handler<CommandType>>;
  const result = handle(command, context);
  return typeof result === 'string'
    ? { accepted: false, reason: result }
    : { accepted: true, changes: result, undoable: !PERMANENT_COMMANDS.includes(command.type) };
}

/** Whether this user could drag the token right now; the interface asks before offering it. */
export const canMoveToken = (state: GameState, user: User, token: Token): boolean =>
  canMove({ state, user, environment: { now: () => 0, random: () => 1, newId: () => '' } }, token);
