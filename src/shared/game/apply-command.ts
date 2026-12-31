import type { DiceSkin } from '../rules/dice-skin';
import { formatDice, parseDice, rollDice, type RandomDie, type RollResult } from '../rules/dice';
import { sceneAreas } from './areas';
import { initiativeBonus, inTurnOrder, leaveBattle, nextTurn } from './battle';
import type { Change } from './changes';
import type { Command, CommandOf, CommandType, Rejection, TokenPatch } from './commands';
import { sceneDrawings } from './drawings';
import { sceneFog, wholeMap } from './fog';
import { shareConditions } from './shared-conditions';
import {
  activeBattle,
  activeScene,
  AREA_LIMITS,
  BATTLE_KEY,
  CAMPAIGN_KEY,
  DRAWING_LIMITS,
  type Area,
  type Battle,
  type Character,
  type Combatant,
  type GameState,
  type Handout,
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

const setHandout = (value: Handout): Change => ({ table: 'handouts', id: value.id, value });

const setBattle = (value: Battle | undefined): Change => ({
  table: 'battle',
  id: BATTLE_KEY,
  value: value ?? null,
});

/** The Master may touch everybody's; a player only their own. */
export const canChangeArea = (user: User, { authorId }: Area): boolean =>
  user.role === 'master' || authorId === user.id;

/** What a player may change about a token of their own. */
const PLAYER_TOKEN_FIELDS: readonly (keyof TokenPatch)[] = [
  'imageId',
  'shape',
  'frameColor',
  'rotation',
  'offGrid',
  'flying',
  'hitPoints',
  'conditions',
];

const isSceneOpenToPlayers = (state: GameState, sceneId: string): boolean =>
  !state.campaign[CAMPAIGN_KEY]?.curtain && sceneId === activeScene(state)?.id;

const isOwnTokenInPlay = ({ state, user }: Context, token: Token): boolean =>
  token.ownerId === user.id && isSceneOpenToPlayers(state, token.sceneId) && !token.hidden;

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

const TWENTY = 20;

interface RollDetails {
  readonly id: string;
  readonly formula: string;
  readonly label: string;
  readonly mode: CommandOf<'dice.roll'>['mode'];
  readonly hidden: boolean;
  readonly skin?: DiceSkin | null | undefined;
}

/** Throws the dice and writes them into the journal, which forgets its oldest rolls. */
const throwDice = (
  { id, formula, label, mode, hidden, skin = null }: RollDetails,
  { state, user, environment }: Context,
): { readonly result: RollResult; readonly changes: readonly Change[] } | Rejection => {
  const parsed = parseDice(formula);
  if (!parsed) return 'badFormula';
  if (state.rolls[id]) return 'duplicate';
  const result = rollDice(parsed, mode, environment.random);
  const oldest = Object.values(state.rolls)
    .sort((a, b) => b.at - a.at)
    .slice(KEPT_ROLLS - 1);
  const value = {
    id,
    at: environment.now(),
    userId: user.id,
    userName: user.name,
    label,
    formula,
    mode,
    dice: [...result.dice],
    modifier: result.modifier,
    total: result.total,
    hidden,
    skin,
  };
  const forgotten = remove(
    'rolls',
    oldest.map((roll) => roll.id),
  );
  return { result, changes: [...forgotten, { table: 'rolls', id, value }] };
};

const withInitiative = (
  state: GameState,
  battle: Battle,
  tokenId: string,
  initiative: number | null,
): Change => {
  const entries = battle.entries.map((entry) =>
    entry.tokenId === tokenId ? { ...entry, initiative } : entry,
  );
  return setBattle({ ...battle, entries: [...inTurnOrder(state, entries)] });
};

/** The fighter this command is about, provided the user may roll for it. */
const findCombatant = (
  context: Context,
  tokenId: string,
): { readonly battle: Battle; readonly token: Token } | Rejection => {
  const battle = activeBattle(context.state);
  const token = context.state.tokens[tokenId];
  if (!token || !battle?.entries.some((entry) => entry.tokenId === tokenId)) return 'missing';
  return isMaster(context) || isOwnTokenInPlay(context, token) ? { battle, token } : 'forbidden';
};

/** Counts down what lasts for a number of rounds, and lifts what is over. */
const beginTurn = (state: GameState, battle: Battle): readonly Change[] => {
  const current = battle.entries.find(({ tokenId }) => tokenId === battle.turnId);
  const token = current && state.tokens[current.tokenId];
  if (!token || !current.effects.length) return [setBattle(battle)];
  const effects = current.effects.map((effect) => ({ ...effect, rounds: effect.rounds - 1 }));
  const over = effects.filter(({ rounds }) => !rounds).map(({ condition }) => condition);
  const updated: Combatant = { ...current, effects: effects.filter(({ rounds }) => rounds) };
  const entries = battle.entries.map((entry) => (entry === current ? updated : entry));
  const conditions = token.conditions.filter((condition) => !over.includes(condition));
  return [
    setBattle({ ...battle, entries }),
    ...(over.length ? [setToken({ ...token, conditions })] : []),
  ];
};

const handlers: { readonly [TType in CommandType]: Handler<TType> } = {
  'campaign.rename': ({ name }, { state }) => {
    const campaign = state.campaign[CAMPAIGN_KEY];
    return campaign
      ? [{ table: 'campaign', id: CAMPAIGN_KEY, value: { ...campaign, name } }]
      : 'missing';
  },
  'campaign.curtain': ({ closed }, { state }) => {
    const campaign = state.campaign[CAMPAIGN_KEY];
    return campaign
      ? [{ table: 'campaign', id: CAMPAIGN_KEY, value: { ...campaign, curtain: closed } }]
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
      ...remove(
        'drawings',
        sceneDrawings(state, id).map((drawing) => drawing.id),
      ),
      ...remove(
        'areas',
        sceneAreas(state, id).map((area) => area.id),
      ),
      ...(state.battle[BATTLE_KEY]?.sceneId === id ? [setBattle(undefined)] : []),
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

  'token.create': ({ tokens, creature }, { state }) => {
    if (tokens.some(({ sceneId }) => !state.scenes[sceneId])) return 'missing';
    if (tokens.some(({ id }) => state.tokens[id])) return 'duplicate';
    const isKnown = (id: string | null): boolean =>
      id === null || id === creature?.id || Boolean(state.creatures[id]);
    if (!tokens.every(({ creatureId }) => isKnown(creatureId))) return 'missing';
    const top = highestOrder(Object.values(state.tokens));
    return [
      // Also when it is known: it may have been changed in the library since.
      ...(creature ? [{ table: 'creatures', id: creature.id, value: creature } as const] : []),
      ...tokens.map((token, index) => setToken({ ...token, order: top + 1 + index })),
    ];
  },
  'token.update': ({ ids, patch }, context) => {
    const tokens = findTokens(context.state, ids);
    if (!tokens) return 'missing';
    const allowed =
      isMaster(context) ||
      (tokens.every((token) => isOwnTokenInPlay(context, token)) &&
        Object.keys(patch).every((field) => PLAYER_TOKEN_FIELDS.some((own) => own === field)));
    if (!allowed) return 'forbidden';
    return tokens.flatMap((token) => updateToken(context, token, patch));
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
  'token.delete': ({ ids }, { state }) => {
    if (!findTokens(state, ids)) return 'missing';
    const battle = state.battle[BATTLE_KEY];
    const isFighting = battle?.entries.some(({ tokenId }) => ids.includes(tokenId));
    return [
      ...remove('tokens', ids),
      ...(battle && isFighting ? [setBattle(leaveBattle(battle, ids))] : []),
    ];
  },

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

  'drawing.add': ({ drawing }, context) => {
    const { state, user } = context;
    const { id, sceneId } = drawing;
    if (!state.scenes[sceneId]) return 'missing';
    if (state.drawings[id]) return 'duplicate';
    if (!isMaster(context) && !isSceneOpenToPlayers(state, sceneId)) return 'forbidden';
    const drawn = sceneDrawings(state, sceneId);
    const oldest = drawn.slice(0, Math.max(0, drawn.length - DRAWING_LIMITS.perScene + 1));
    const value = { ...drawing, authorId: user.id, order: highestOrder(drawn) + 1 };
    return [
      ...remove(
        'drawings',
        oldest.map((old) => old.id),
      ),
      { table: 'drawings', id, value },
    ];
  },
  'drawing.erase': ({ ids }, context) => {
    const drawings = ids.map((id) => context.state.drawings[id]);
    if (!drawings.every((drawing) => drawing !== undefined)) return 'missing';
    const mayErase =
      isMaster(context) || drawings.every(({ authorId }) => authorId === context.user.id);
    return mayErase ? remove('drawings', ids) : 'forbidden';
  },
  'drawing.clear': ({ sceneId }, { state }) =>
    remove(
      'drawings',
      sceneDrawings(state, sceneId).map((drawing) => drawing.id),
    ),

  'area.add': ({ area }, context) => {
    const { state, user } = context;
    if (!state.scenes[area.sceneId]) return 'missing';
    if (state.areas[area.id]) return 'duplicate';
    if (!isMaster(context) && !isSceneOpenToPlayers(state, area.sceneId)) return 'forbidden';
    const placed = sceneAreas(state, area.sceneId);
    const oldest = placed.slice(0, Math.max(0, placed.length - AREA_LIMITS.perScene + 1));
    const value = { ...area, authorId: user.id, order: highestOrder(placed) + 1 };
    return [
      ...remove(
        'areas',
        oldest.map(({ id }) => id),
      ),
      { table: 'areas', id: area.id, value },
    ];
  },
  'area.move': ({ id, x, y, angle }, context) => {
    const area = context.state.areas[id];
    if (!area) return 'missing';
    if (!canChangeArea(context.user, area)) return 'forbidden';
    return [{ table: 'areas', id, value: { ...area, x, y, angle } }];
  },
  'area.remove': ({ ids }, { state, user }) => {
    const areas = ids.map((id) => state.areas[id]);
    if (!areas.every((area) => area !== undefined)) return 'missing';
    return areas.every((area) => canChangeArea(user, area)) ? remove('areas', ids) : 'forbidden';
  },

  'handout.add': ({ handout }, { state }) => {
    if (state.handouts[handout.id]) return 'duplicate';
    const order = highestOrder(Object.values(state.handouts)) + 1;
    return [setHandout({ ...handout, order, shownTo: [], shownAt: 0 })];
  },
  'handout.rename': ({ id, name }, { state }) => {
    const handout = state.handouts[id];
    return handout ? [setHandout({ ...handout, name })] : 'missing';
  },
  'handout.delete': ({ id }, { state }) =>
    state.handouts[id] ? remove('handouts', [id]) : 'missing',
  'handout.show': ({ id, to }, { state, environment }) => {
    const handout = state.handouts[id];
    if (!handout || !to.every((playerId) => state.players[playerId])) return 'missing';
    // One picture at a time: a new one takes the place of the old on the same screen.
    const replaced = Object.values(state.handouts).filter(
      (other) => other.id !== id && other.shownTo.some((playerId) => to.includes(playerId)),
    );
    return [
      ...replaced.map((other) =>
        setHandout({
          ...other,
          shownTo: other.shownTo.filter((playerId) => !to.includes(playerId)),
        }),
      ),
      setHandout({ ...handout, shownTo: to, shownAt: environment.now() }),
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

  'creature.save': ({ creature }) => [{ table: 'creatures', id: creature.id, value: creature }],
  'creature.delete': ({ id }, { state }) => {
    if (!state.creatures[id]) return 'missing';
    const placed = Object.values(state.tokens).filter(({ creatureId }) => creatureId === id);
    return [
      { table: 'creatures', id, value: null },
      ...placed.map((token) => setToken({ ...token, creatureId: null })),
    ];
  },

  'battle.join': ({ tokenIds }, { state, environment }) => {
    const scene = activeScene(state);
    const tokens = findTokens(state, tokenIds);
    if (!scene || !tokens?.every(({ sceneId }) => sceneId === scene.id)) return 'missing';
    const battle = activeBattle(state) ?? {
      sceneId: scene.id,
      round: 0,
      turnId: null,
      entries: [],
    };
    const present = new Set(battle.entries.map(({ tokenId }) => tokenId));
    const joining = tokens.filter(({ id }) => !present.has(id));
    // By the rules, identical monsters share one roll and act together.
    const shared = new Map(
      battle.entries.flatMap(({ tokenId, initiative }) => {
        const kind = state.tokens[tokenId]?.creatureId;
        return kind && initiative !== null ? [[kind, initiative] as const] : [];
      }),
    );
    const roll = (token: Token): number => {
      const known = token.creatureId === null ? undefined : shared.get(token.creatureId);
      const initiative = known ?? environment.random(TWENTY) + initiativeBonus(state, token);
      if (token.creatureId !== null) shared.set(token.creatureId, initiative);
      return initiative;
    };
    const entries = joining.map((token) => ({
      tokenId: token.id,
      initiative: token.ownerId === null ? roll(token) : null,
      effects: [],
    }));
    return [
      setBattle({
        ...battle,
        entries: [...inTurnOrder(state, [...battle.entries, ...entries])],
      }),
    ];
  },
  'battle.leave': ({ tokenIds }, { state }) => {
    const battle = activeBattle(state);
    return battle ? [setBattle(leaveBattle(battle, tokenIds))] : 'missing';
  },
  'battle.roll': ({ id, tokenId, label, mode, skin }, context) => {
    const combatant = findCombatant(context, tokenId);
    if (typeof combatant === 'string') return combatant;
    const formula = formatDice(
      {
        groups: [{ count: 1, sides: TWENTY, sign: 1 }],
        modifier: initiativeBonus(context.state, combatant.token),
      },
      'd',
    );
    const thrown = throwDice({ id, formula, label, mode, hidden: false, skin }, context);
    if (typeof thrown === 'string') return thrown;
    const { battle } = combatant;
    return [...thrown.changes, withInitiative(context.state, battle, tokenId, thrown.result.total)];
  },
  'battle.setInitiative': ({ tokenId, initiative }, context) => {
    const combatant = findCombatant(context, tokenId);
    return typeof combatant === 'string'
      ? combatant
      : [withInitiative(context.state, combatant.battle, tokenId, initiative)];
  },
  'battle.next': (_command, { state }) => {
    const battle = activeBattle(state);
    const next = battle && nextTurn(state, battle);
    return next ? beginTurn(state, next) : 'missing';
  },
  'battle.finish': ({ tokenId }, context) => {
    const battle = activeBattle(context.state);
    if (!battle || battle.turnId !== tokenId) return 'missing';
    if (!isMaster(context) && context.state.tokens[tokenId]?.ownerId !== context.user.id) {
      return 'forbidden';
    }
    const next = nextTurn(context.state, battle);
    return next ? beginTurn(context.state, next) : 'missing';
  },
  'battle.turn': ({ tokenId }, { state }) => {
    const battle = activeBattle(state);
    if (!battle?.entries.some((entry) => entry.tokenId === tokenId)) return 'missing';
    return [setBattle({ ...battle, turnId: tokenId, round: Math.max(1, battle.round) })];
  },
  'battle.effect': ({ tokenId, condition, rounds }, { state }) => {
    const battle = activeBattle(state);
    const token = state.tokens[tokenId];
    if (!token || !battle?.entries.some((entry) => entry.tokenId === tokenId)) return 'missing';
    const entries = battle.entries.map((entry) =>
      entry.tokenId === tokenId
        ? {
            ...entry,
            effects: [
              ...entry.effects.filter((effect) => effect.condition !== condition),
              { condition, rounds },
            ],
          }
        : entry,
    );
    const conditions = [...new Set([...token.conditions, condition])];
    return [setBattle({ ...battle, entries }), setToken({ ...token, conditions })];
  },
  'battle.end': (_command, { state }) =>
    state.battle[BATTLE_KEY] ? [setBattle(undefined)] : 'missing',

  'dice.roll': (command, context) => {
    if (command.hidden && !isMaster(context)) return 'forbidden';
    const thrown = throwDice(command, context);
    return typeof thrown === 'string' ? thrown : thrown.changes;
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
  'drawing.add',
  'drawing.erase',
  'area.add',
  'area.move',
  'area.remove',
  'character.create',
  'character.update',
  'character.portrait',
  'battle.roll',
  'battle.setInitiative',
  'battle.finish',
  'dice.roll',
];

/**
 * A roll cannot be taken back, and people coming and going is not an edit. Undoing the curtain by
 * accident would show the players what is behind it.
 */
const PERMANENT_COMMANDS: readonly CommandType[] = [
  'dice.roll',
  'battle.roll',
  'player.accept',
  'player.remove',
  'scene.activate',
  'campaign.curtain',
  'handout.show',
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
    : {
        accepted: true,
        changes: shareConditions(state, result),
        undoable: !PERMANENT_COMMANDS.includes(command.type),
      };
}

/** Whether this user could drag the token right now; the interface asks before offering it. */
export const canMoveToken = (state: GameState, user: User, token: Token): boolean =>
  canMove({ state, user, environment: { now: () => 0, random: () => 1, newId: () => '' } }, token);
