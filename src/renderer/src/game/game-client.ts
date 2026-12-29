import type { SessionStatus } from '@shared/campaigns';
import type { User } from '@shared/game/apply-command';
import { applyChanges } from '@shared/game/changes';
import type { Command } from '@shared/game/commands';
import type { ClientMessage, Failure, ServerMessage } from '@shared/game/protocol';
import type { GameState, Roll } from '@shared/game/state';
import type { Point } from '@shared/geometry';

export interface GameSnapshot {
  readonly status: SessionStatus;
  /** Undefined until the host has let this application in. */
  readonly game: { readonly user: User; readonly state: GameState } | undefined;
}

export interface PointerSignal {
  readonly name: string;
  readonly color: string;
  readonly point: Point;
}

export interface GameEvents {
  readonly failure: Failure;
  readonly roll: Roll;
  readonly pointer: PointerSignal;
  /** Tokens on their way in somebody else's hand. */
  readonly drag: readonly (Point & { readonly id: string })[];
}

type Listeners = { readonly [TName in keyof GameEvents]: Set<(event: GameEvents[TName]) => void> };

const INITIAL: GameSnapshot = { status: { status: 'connecting' }, game: undefined };

/** The window's copy of the game: follows the host and passes on what the user wants to do. */
export class GameClient {
  #snapshot = INITIAL;
  readonly #subscribers = new Set<() => void>();
  readonly #listeners: Listeners = {
    failure: new Set(),
    roll: new Set(),
    pointer: new Set(),
    drag: new Set(),
  };
  readonly #unsubscribe: readonly (() => void)[];

  constructor() {
    this.#unsubscribe = [
      window.maptool.onSessionMessage((message) => {
        this.#receive(message);
      }),
      window.maptool.onSessionStatus((status) => {
        this.#update({ ...this.#snapshot, status });
      }),
    ];
  }

  // Arrow functions: both are handed to React as they are.
  readonly getSnapshot = (): GameSnapshot => this.#snapshot;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.#subscribers.add(listener);
    return () => {
      this.#subscribers.delete(listener);
    };
  };

  on<TName extends keyof GameEvents>(
    name: TName,
    listener: (event: GameEvents[TName]) => void,
  ): () => void {
    this.#listeners[name].add(listener);
    return () => {
      this.#listeners[name].delete(listener);
    };
  }

  run(command: Command): void {
    this.send({ type: 'command', requestId: crypto.randomUUID(), command });
  }

  undo(): void {
    this.send({ type: 'undo', requestId: crypto.randomUUID() });
  }

  redo(): void {
    this.send({ type: 'redo', requestId: crypto.randomUUID() });
  }

  send(message: ClientMessage): void {
    window.maptool.sendToSession(message);
  }

  emit<TName extends keyof GameEvents>(name: TName, event: GameEvents[TName]): void {
    this.#listeners[name].forEach((listener) => {
      listener(event);
    });
  }

  dispose(): void {
    this.#unsubscribe.forEach((unsubscribe) => {
      unsubscribe();
    });
  }

  #update(snapshot: GameSnapshot): void {
    this.#snapshot = snapshot;
    this.#subscribers.forEach((notify) => {
      notify();
    });
  }

  #receive(message: ServerMessage): void {
    if (message.type === 'welcome') {
      const { user, state } = message;
      this.#update({ ...this.#snapshot, game: { user, state } });
    }
    if (message.type === 'changes' && this.#snapshot.game) {
      const { game } = this.#snapshot;
      const state = applyChanges(game.state, message.changes);
      this.#update({ ...this.#snapshot, game: { ...game, state } });
      message.changes.forEach((change) => {
        if (change.table === 'rolls' && change.value) this.emit('roll', change.value);
      });
    }
    if (message.type === 'failed') this.emit('failure', message.reason);
    if (message.type === 'drag') this.emit('drag', message.tokens);
    if (message.type === 'pointer') this.emit('pointer', message);
  }
}
