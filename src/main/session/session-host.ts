import { createHash, randomBytes } from 'node:crypto';
import {
  applyCommand,
  canMoveToken,
  type Environment,
  type User,
} from '@shared/game/apply-command';
import { applyChanges, diffStates, invertChanges, type Change } from '@shared/game/changes';
import type { Command } from '@shared/game/commands';
import { isAreaRevealed, isRevealed, sceneFog, type Area } from '@shared/game/fog';
import {
  ClientMessageSchema,
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  type ClientMessage,
  type Failure,
  type Hello,
  type ServerMessage,
} from '@shared/game/protocol';
import { activeScene, CAMPAIGN_KEY, type GameState, type Player } from '@shared/game/state';
import { visibleState } from '@shared/game/visibility';

export interface Connection {
  /** Anything a client sent, not yet checked. */
  readonly receive: (raw: unknown) => void;
  readonly close: () => void;
}

export interface Client {
  readonly send: (message: ServerMessage) => void;
  /** Ends the connection after the last message has gone out. */
  readonly disconnect: () => void;
}

export interface SessionHostOptions {
  readonly state: GameState;
  readonly environment: Environment;
  /** Called before a change takes effect; if it throws, the change does not happen. */
  readonly save: (changes: readonly Change[], next: GameState) => void;
  readonly masterName: string;
}

interface Session {
  readonly client: Client;
  readonly user: User;
  readonly assetToken: string;
  /** What the client has been told so far; undefined while waiting at the door. */
  seen: GameState | undefined;
}

interface HistoryEntry {
  readonly before: readonly Change[];
  readonly after: readonly Change[];
}

interface History {
  readonly done: readonly HistoryEntry[];
  readonly undone: readonly HistoryEntry[];
}

const MASTER_ID = 'master';
const MASTER_COLOR = '#d9a441';
const PLAYER_COLORS = [
  '#5b8def',
  '#58b368',
  '#c65bcf',
  '#e2703a',
  '#3bb3b3',
  '#d2526b',
  '#8f7be8',
  '#a3a847',
] as const;
const HISTORY_LIMIT = 100;
const PLAYER_ID_LENGTH = 24;
const TOKEN_BYTES = 24;
const EMPTY_HISTORY: History = { done: [], undone: [] };

const playerIdOf = (key: string): string =>
  createHash('sha256').update(key).digest('hex').slice(0, PLAYER_ID_LENGTH);

const setPlayer = (value: Player): Change => ({ table: 'players', id: value.id, value });

const everyoneOffline = (state: GameState): GameState => ({
  ...state,
  players: Object.fromEntries(
    Object.entries(state.players).map(([id, player]) => [
      id,
      { ...player, online: false, loadedSceneId: null },
    ]),
  ),
});

/**
 * The one authority over a running game. Knows nothing about networks or windows: the Master's own
 * interface and every player are clients that differ only in what they may do and see.
 */
export class SessionHost {
  #state: GameState;
  readonly #sessions = new Set<Session>();
  readonly #histories = new Map<string, History>();

  constructor(private readonly options: SessionHostOptions) {
    this.#state = everyoneOffline(options.state);
  }

  get state(): GameState {
    return this.#state;
  }

  connectMaster(client: Client): Connection {
    const user: User = { id: MASTER_ID, name: this.options.masterName, role: 'master' };
    return this.#open({ client, user, assetToken: '', seen: undefined });
  }

  /** The caller has already checked the room code. */
  connectPlayer(hello: Hello, client: Client): Connection | undefined {
    const id = playerIdOf(hello.key);
    const known = this.#state.players[id];
    const others = [...this.#sessions].filter(
      ({ user }) => user.role === 'player' && user.id !== id,
    );
    if (hello.version !== PROTOCOL_VERSION) {
      this.#refuse(client, 'version');
      return undefined;
    }
    if (others.length >= MAX_PLAYERS) {
      this.#refuse(client, 'full');
      return undefined;
    }

    [...this.#sessions]
      .filter(({ user }) => user.id === id)
      .forEach((session) => {
        this.#end(session, 'replaced');
      });
    const session: Session = {
      client,
      user: { id, name: hello.name, role: 'player' },
      assetToken: randomBytes(TOKEN_BYTES).toString('hex'),
      seen: undefined,
    };
    const player: Player = {
      id,
      name: hello.name,
      color: known?.color ?? this.#freeColor(),
      accepted: known?.accepted ?? false,
      online: true,
      loadedSceneId: null,
    };
    if (!player.accepted) client.send({ type: 'waiting' });
    this.#sessions.add(session);
    this.#commit([setPlayer(player)]);
    return this.#connection(session);
  }

  /** Whether the holder of the token may download this map at all, or this piece of it. */
  canReadMap(assetToken: string, mapId: string, area: Area | undefined): boolean {
    if (!this.#isAdmitted(assetToken)) return false;
    const scene = this.#isCurtainClosed ? undefined : activeScene(this.#state);
    if (scene?.mapId !== mapId) return false;
    if (!scene.fogEnabled || !area) return true;
    return isAreaRevealed(sceneFog(this.#state, scene.id), area);
  }

  get #isCurtainClosed(): boolean {
    return this.#state.campaign[CAMPAIGN_KEY]?.curtain === true;
  }

  canUseImages(assetToken: string): boolean {
    return this.#isAdmitted(assetToken);
  }

  /** Replaces the whole game, as when a restore point is opened. */
  replaceState(state: GameState): void {
    const online = new Set([...this.#sessions].map(({ user }) => user.id));
    const next: GameState = {
      ...state,
      players: Object.fromEntries(
        Object.entries({ ...state.players, ...this.#state.players }).map(([id, player]) => [
          id,
          { ...player, online: online.has(id) },
        ]),
      ),
    };
    this.#histories.clear();
    this.#commit(diffStates(this.#state, next));
  }

  /** Sends the players home; the Master plays on. */
  endForPlayers(): void {
    const leaving = [...this.#sessions].filter(({ user }) => user.role === 'player');
    leaving.forEach((session) => {
      this.#end(session, 'ended');
    });
    const players = leaving
      .map(({ user }) => this.#state.players[user.id])
      .filter((player) => player !== undefined);
    if (players.length) {
      this.#commit(
        players.map((player) => setPlayer({ ...player, online: false, loadedSceneId: null })),
      );
    }
  }

  #isAdmitted(assetToken: string): boolean {
    return [...this.#sessions].some(
      (session) => session.assetToken && session.assetToken === assetToken && session.seen,
    );
  }

  #refuse(client: Client, reason: 'version' | 'full'): void {
    client.send({ type: 'refused', reason });
    client.disconnect();
  }

  #open(session: Session): Connection {
    this.#sessions.add(session);
    this.#synchronise(session);
    return this.#connection(session);
  }

  #connection(session: Session): Connection {
    return {
      receive: (raw) => {
        if (this.#sessions.has(session)) this.#receive(session, raw);
      },
      close: () => {
        if (!this.#sessions.delete(session)) return;
        const player = this.#state.players[session.user.id];
        if (player) this.#commit([setPlayer({ ...player, online: false, loadedSceneId: null })]);
      },
    };
  }

  #end(session: Session, reason: 'removed' | 'replaced' | 'ended'): void {
    this.#sessions.delete(session);
    session.client.send({ type: 'refused', reason });
    session.client.disconnect();
  }

  #freeColor(): string {
    const used = new Set(Object.values(this.#state.players).map(({ color }) => color));
    return PLAYER_COLORS.find((color) => !used.has(color)) ?? PLAYER_COLORS[0];
  }

  #receive(session: Session, raw: unknown): void {
    const parsed = ClientMessageSchema.safeParse(raw);
    // A client of the same protocol version never sends this, so there is nobody to explain it to.
    if (!parsed.success || !session.seen) return;
    const message = parsed.data;
    const handlers: {
      readonly [TType in ClientMessage['type']]: (
        message: Extract<ClientMessage, { type: TType }>,
      ) => void;
    } = {
      command: ({ requestId, command }) => {
        this.#report(session, requestId, this.#run(session.user, command));
      },
      undo: ({ requestId }) => {
        this.#report(session, requestId, this.#travel(session.user, 'undo'));
      },
      redo: ({ requestId }) => {
        this.#report(session, requestId, this.#travel(session.user, 'redo'));
      },
      drag: ({ tokens }) => {
        this.#relayDrag(session, tokens);
      },
      pointer: ({ point }) => {
        const color = this.#state.players[session.user.id]?.color ?? MASTER_COLOR;
        this.#others(session).forEach(({ client, user }) => {
          if (this.#isCurtainClosed && user.role !== 'master') return;
          client.send({ type: 'pointer', name: session.user.name, color, point });
        });
      },
      loaded: ({ sceneId }) => {
        const player = this.#state.players[session.user.id];
        if (!player || player.loadedSceneId === sceneId) return;
        this.#commit([setPlayer({ ...player, loadedSceneId: sceneId })]);
      },
    };
    // The table above pairs every type with its own handler; a lookup loses that pairing.
    (handlers[message.type] as (message: ClientMessage) => void)(message);
  }

  #report(session: Session, requestId: string, failure: Failure | undefined): void {
    if (failure) session.client.send({ type: 'failed', requestId, reason: failure });
  }

  #run(user: User, command: Command): Failure | undefined {
    const outcome = applyCommand(this.#state, command, user, this.options.environment);
    if (!outcome.accepted) return outcome.reason;
    const before = invertChanges(this.#state, outcome.changes);
    if (!this.#commit(outcome.changes)) return 'notSaved';
    if (outcome.undoable) {
      const { done } = this.#histories.get(user.id) ?? EMPTY_HISTORY;
      this.#histories.set(user.id, {
        done: [...done, { before, after: outcome.changes }].slice(-HISTORY_LIMIT),
        undone: [],
      });
    }
    return undefined;
  }

  #travel(user: User, direction: 'undo' | 'redo'): Failure | undefined {
    const history = this.#histories.get(user.id) ?? EMPTY_HISTORY;
    const source = direction === 'undo' ? history.done : history.undone;
    const entry = source.at(-1);
    if (!entry) return 'nothingToUndo';
    const [expected, wanted] =
      direction === 'undo' ? [entry.after, entry.before] : [entry.before, entry.after];
    const rest = source.slice(0, -1);
    // Someone has touched the same things since; bringing old values back would erase their work.
    const intact = !diffStates(this.#state, applyChanges(this.#state, expected)).length;
    if (!intact) {
      this.#histories.set(user.id, EMPTY_HISTORY);
      return 'conflict';
    }
    if (!this.#commit(wanted)) return 'notSaved';
    this.#histories.set(
      user.id,
      direction === 'undo'
        ? { done: rest, undone: [...history.undone, entry] }
        : { done: [...history.done, entry], undone: rest },
    );
    return undefined;
  }

  /** Saves first, then changes the game, then tells everyone what they are allowed to know. */
  #commit(changes: readonly Change[]): boolean {
    const next = applyChanges(this.#state, changes);
    try {
      this.options.save(changes, next);
    } catch (error) {
      console.error('The change could not be saved', error);
      return false;
    }
    this.#state = next;
    [...this.#sessions].forEach((session) => {
      this.#synchronise(session);
    });
    return true;
  }

  #synchronise(session: Session): void {
    const { user, client, assetToken } = session;
    const player = this.#state.players[user.id];
    if (user.role === 'player' && !player) {
      this.#end(session, 'removed');
      return;
    }
    if (user.role === 'player' && !player?.accepted) return;
    const visible = visibleState(this.#state, user);
    if (!session.seen) {
      session.seen = visible;
      client.send({ type: 'welcome', user, state: visible, assetToken });
      return;
    }
    const changes = diffStates(session.seen, visible);
    session.seen = visible;
    if (changes.length) client.send({ type: 'changes', changes: [...changes] });
  }

  #others(session: Session): readonly Session[] {
    return [...this.#sessions].filter((other) => other !== session && other.seen);
  }

  #relayDrag(session: Session, moves: Extract<ClientMessage, { type: 'drag' }>['tokens']): void {
    const allowed = moves.filter(({ id }) => {
      const token = this.#state.tokens[id];
      return token && canMoveToken(this.#state, session.user, token);
    });
    const scene = activeScene(this.#state);
    const fog = scene?.fogEnabled ? sceneFog(this.#state, scene.id) : undefined;
    this.#others(session).forEach(({ client, user, seen }) => {
      const tokens = allowed.filter(
        (move) =>
          // One who is invisible is known to others, but not where they are.
          scene &&
          seen?.tokens[move.id]?.sceneId === scene.id &&
          // Otherwise a monster dragged into the dark would still be seen on its way there.
          (user.role === 'master' ||
            !fog ||
            seen.tokens[move.id]?.ownerId === user.id ||
            isRevealed(fog, move)),
      );
      if (tokens.length) client.send({ type: 'drag', userId: session.user.id, tokens });
    });
  }
}
