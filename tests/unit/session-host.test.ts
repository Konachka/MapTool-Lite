import { afterEach, describe, expect, test, vi } from 'vitest';
import { applyChanges } from '@shared/game/changes';
import type { Command } from '@shared/game/commands';
import { PROTOCOL_VERSION, type Hello, type ServerMessage } from '@shared/game/protocol';
import { createGameState, type GameState } from '@shared/game/state';
import { SessionHost, type Connection } from '../../src/main/session/session-host';
import { MASTER, newToken, play, tavern, testEnvironment } from './game-fixtures';

/** Plays the part of an application at the other end: keeps the state it was told about. */
class FakeClient {
  readonly messages: ServerMessage[] = [];
  state: GameState | undefined;
  disconnected = false;
  connection: Connection | undefined;

  readonly send = (message: ServerMessage): void => {
    this.messages.push(message);
    if (message.type === 'welcome') this.state = message.state;
    if (message.type === 'changes' && this.state) {
      this.state = applyChanges(this.state, message.changes);
    }
  };

  readonly disconnect = (): void => {
    this.disconnected = true;
  };

  command(command: Command, requestId = 'request'): void {
    this.connection?.receive({ type: 'command', requestId, command });
  }

  last<TType extends ServerMessage['type']>(
    type: TType,
  ): Extract<ServerMessage, { type: TType }> | undefined {
    // findLast() keeps the union; the predicate has just selected this member.
    return this.messages.findLast((message) => message.type === type) as
      Extract<ServerMessage, { type: TType }> | undefined;
  }
}

const hello = (name: string): Hello => ({
  type: 'hello',
  version: PROTOCOL_VERSION,
  code: '',
  name,
  key: `secret key of ${name}`,
});

const start = (
  state = tavern(),
  save = vi.fn(),
): { host: SessionHost; master: FakeClient; save: typeof save } => {
  const host = new SessionHost({
    state,
    save,
    environment: testEnvironment(),
    masterName: 'Мастер',
  });
  const master = new FakeClient();
  master.connection = host.connectMaster(master);
  return { host, master, save };
};

const join = (host: SessionHost, name: string): FakeClient => {
  const client = new FakeClient();
  client.connection = host.connectPlayer(hello(name), client);
  return client;
};

/** Joins, is let in and receives the hero token. */
const joinAsHero = (
  host: SessionHost,
  master: FakeClient,
  name = 'Вера',
): { client: FakeClient; id: string } => {
  const client = join(host, name);
  const id = Object.values(host.state.players).find((player) => player.name === name)?.id ?? '';
  master.command({ type: 'player.accept', id });
  master.command({ type: 'token.update', ids: ['hero'], patch: { ownerId: id } });
  return { client, id };
};

const move = (id: string, x = 111): Command => ({ type: 'token.move', moves: [{ id, x, y: 222 }] });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('joining', () => {
  test('a newcomer sees nothing until the Master lets them in', () => {
    const { host, master } = start();
    const client = join(host, 'Вера');
    client.command(move('hero'));
    expect(client.messages).toEqual([{ type: 'waiting' }]);
    const newcomer = Object.values(master.state?.players ?? {}).find(({ name }) => name === 'Вера');
    expect(newcomer).toMatchObject({ accepted: false, online: true });
    expect(JSON.stringify(newcomer)).not.toContain('secret key');
    expect(host.state.tokens['hero']?.x).toBe(500);

    master.command({ type: 'player.accept', id: newcomer?.id ?? '' });
    expect(client.last('welcome')?.user).toMatchObject({ name: 'Вера', role: 'player' });
  });

  test('whoever was let in once comes back without asking, and only once at a time', () => {
    const { host, master } = start();
    const { client, id } = joinAsHero(host, master);
    client.connection?.close();
    expect(host.state.players[id]?.online).toBe(false);
    const second = join(host, 'Вера');
    expect(second.last('welcome')?.state.tokens['hero']?.ownerId).toBe(id);
    const third = join(host, 'Вера');
    expect(second.last('refused')?.reason).toBe('replaced');
    second.connection?.close();
    expect(host.state.players[id]?.online).toBe(true);
    expect(third.last('welcome')).toBeDefined();
  });

  test('removing a player ends the connection and frees the tokens', () => {
    const { host, master } = start();
    const { client, id } = joinAsHero(host, master);
    master.command({ type: 'player.remove', id });
    expect(client.last('refused')?.reason).toBe('removed');
    expect(client.disconnected).toBe(true);
    expect(host.state.tokens['hero']?.ownerId).toBeNull();
  });

  test('refuses another version and a ninth player', () => {
    const { host } = start({ ...tavern(), players: {} });
    const old = new FakeClient();
    host.connectPlayer({ ...hello('Старый'), version: 0 }, old);
    expect(old.last('refused')?.reason).toBe('version');
    Array.from({ length: 8 }, (_, index) => join(host, `Игрок ${index}`));
    expect(join(host, 'Лишний').last('refused')?.reason).toBe('full');
  });
});

describe('keeping everyone in step', () => {
  test('every client ends up with exactly what it may see', () => {
    const { host, master } = start();
    const { client } = joinAsHero(host, master);
    client.command(move('hero'));
    master.command(move('goblin', 333));
    master.command({ type: 'token.update', ids: ['assassin'], patch: { hidden: false } });
    expect(master.state).toEqual(host.state);
    expect(client.state?.tokens).toMatchObject({
      hero: { x: 111 },
      goblin: { x: 333, notes: '', hitPoints: null },
      assassin: { hidden: false },
    });
    master.command({ type: 'token.update', ids: ['assassin'], patch: { hidden: true } });
    expect(client.state?.tokens['assassin']).toBeUndefined();
  });

  test('nothing is sent when a player may not know that something happened', () => {
    const { host, master } = start();
    const { client } = joinAsHero(host, master);
    const before = client.messages.length;
    master.command(move('assassin'));
    master.command({ type: 'token.update', ids: ['goblin'], patch: { notes: 'предатель' } });
    master.command({ type: 'token.create', tokens: [newToken('x', { sceneId: 'dungeon' })] });
    expect(client.messages).toHaveLength(before);
  });

  test('a refusal goes only to the one who asked', () => {
    const { host, master } = start();
    const { client } = joinAsHero(host, master);
    client.command(move('goblin'), 'my-request');
    expect(client.last('failed')).toEqual({
      type: 'failed',
      requestId: 'my-request',
      reason: 'forbidden',
    });
    expect(master.last('failed')).toBeUndefined();
  });

  test.each([
    { raw: null },
    { raw: 'text' },
    { raw: { type: 'command', requestId: 'r', command: { type: 'token.delete', ids: [] } } },
    { raw: { type: 'command', requestId: 'r', command: { type: '__proto__' } } },
    { raw: { type: 'constructor' } },
  ])('ignores nonsense: $raw', ({ raw }) => {
    const { host, master } = start();
    const before = host.state;
    master.connection?.receive(raw);
    expect(host.state).toBe(before);
  });

  test('if saving fails, the change does not happen', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { host, master, save } = start();
    save.mockImplementationOnce(() => {
      throw new Error('disk full');
    });
    master.command(move('goblin'));
    expect(host.state.tokens['goblin']?.x).toBe(900);
    expect(master.last('failed')?.reason).toBe('notSaved');
  });
});

describe('undo', () => {
  const press = (client: FakeClient, type: 'undo' | 'redo'): void => {
    client.connection?.receive({ type, requestId: type });
  };

  test('goes back and forth through one’s own actions', () => {
    const { host, master } = start();
    master.command(move('goblin', 1));
    master.command(move('goblin', 2));
    press(master, 'undo');
    expect(host.state.tokens['goblin']?.x).toBe(1);
    press(master, 'undo');
    expect(host.state.tokens['goblin']?.x).toBe(900);
    press(master, 'redo');
    press(master, 'redo');
    expect(host.state.tokens['goblin']?.x).toBe(2);
    press(master, 'redo');
    expect(master.last('failed')?.reason).toBe('nothingToUndo');
  });

  test('never erases what somebody else did in the meantime', () => {
    const { host, master } = start();
    const { client } = joinAsHero(host, master);
    client.command(move('hero', 1));
    master.command(move('hero', 2));
    press(client, 'undo');
    expect(client.last('failed')?.reason).toBe('conflict');
    expect(host.state.tokens['hero']?.x).toBe(2);
  });

  test('leaves unrelated work of others alone', () => {
    const { host, master } = start();
    const { client } = joinAsHero(host, master);
    client.command(move('hero', 1));
    master.command(move('goblin', 2));
    press(client, 'undo');
    expect(host.state.tokens).toMatchObject({ hero: { x: 500 }, goblin: { x: 2 } });
  });

  test('restores a deleted scene with everything on it', () => {
    const { host, master } = start();
    const before = host.state;
    master.command({ type: 'scene.delete', id: 'tavern' });
    press(master, 'undo');
    expect(host.state).toEqual(before);
  });
});

describe('dragging and pointing', () => {
  const drag = (client: FakeClient, id: string, x: number): void => {
    client.connection?.receive({ type: 'drag', tokens: [{ id, x, y: 500 }] });
  };

  test('others see a token on its way, but the game is not changed', () => {
    const { host, master } = start();
    const { client } = joinAsHero(host, master);
    drag(client, 'hero', 640);
    expect(master.last('drag')?.tokens).toEqual([{ id: 'hero', x: 640, y: 500 }]);
    expect(host.state.tokens['hero']?.x).toBe(500);
    drag(client, 'goblin', 640);
    expect(master.messages.filter(({ type }) => type === 'drag')).toHaveLength(1);
  });

  test('the way of an invisible friend is not shown, even in a battle', () => {
    const { host, master } = start();
    const { client } = joinAsHero(host, master);
    master.command({ type: 'token.update', ids: ['friend'], patch: { conditions: ['invisible'] } });
    master.command({ type: 'battle.join', tokenIds: ['friend'] });
    drag(master, 'friend', 640);
    expect(client.last('drag')).toBeUndefined();
  });

  test('hidden tokens and tokens entering the fog are not betrayed', () => {
    const { host, master } = start();
    const { client } = joinAsHero(host, master);
    drag(master, 'assassin', 640);
    expect(client.last('drag')).toBeUndefined();
    master.command({ type: 'scene.update', id: 'tavern', patch: { fogEnabled: true } });
    master.command({
      type: 'fog.draw',
      id: 'opening',
      sceneId: 'tavern',
      shape: {
        kind: 'rectangle',
        operation: 'reveal',
        from: { x: 800, y: 400 },
        to: { x: 1000, y: 600 },
      },
    });
    drag(master, 'goblin', 950);
    drag(master, 'goblin', 2000);
    expect(client.messages.filter(({ type }) => type === 'drag')).toHaveLength(1);
  });
});

test('maps and pictures are only for those who were let in', () => {
  const { host, master } = start();
  const client = join(host, 'Вера');
  expect(host.canUseImages('')).toBe(false);
  const id = Object.values(host.state.players).find(({ name }) => name === 'Вера')?.id ?? '';
  master.command({ type: 'player.accept', id });
  const token = client.last('welcome')?.assetToken ?? '';
  const mapId = host.state.scenes['tavern']?.mapId ?? '';
  expect(host.canReadMap(token, mapId, undefined)).toBe(true);
  expect(host.canReadMap(token, 'b'.repeat(64), undefined)).toBe(false);
  master.command({ type: 'campaign.curtain', closed: true });
  expect(host.canReadMap(token, mapId, undefined)).toBe(false);
  master.command({ type: 'campaign.curtain', closed: false });
  master.command({ type: 'scene.update', id: 'tavern', patch: { fogEnabled: true } });
  expect(host.canReadMap(token, mapId, { left: 0, top: 0, right: 512, bottom: 512 })).toBe(false);
  client.connection?.close();
  expect(host.canReadMap(token, mapId, undefined)).toBe(false);
});

test('opening a restore point keeps the people at the table', () => {
  const { host, master } = start();
  const { client, id } = joinAsHero(host, master);
  host.replaceState(play(createGameState('campaign-1', 'Раньше'), MASTER));
  expect(client.disconnected).toBe(false);
  expect(client.state?.campaign['campaign']?.name).toBe('Раньше');
  expect(host.state.players[id]).toMatchObject({ accepted: true, online: true });
  expect(host.state.tokens).toEqual({});
});

test('ending the game for players leaves the Master at the table', () => {
  const { host, master } = start();
  const { client, id } = joinAsHero(host, master);
  host.endForPlayers();
  expect(client.last('refused')?.reason).toBe('ended');
  expect(host.state.players[id]?.online).toBe(false);
  master.command(move('goblin'));
  expect(host.state.tokens['goblin']?.x).toBe(111);
});

test('the Master learns who has the map on the screen', () => {
  const { host, master } = start();
  const { client, id } = joinAsHero(host, master);
  const loaded = (): string | null | undefined => master.state?.players[id]?.loadedSceneId;
  expect(loaded()).toBeNull();
  client.connection?.receive({ type: 'loaded', sceneId: 'tavern' });
  expect(loaded()).toBe('tavern');
  client.connection?.close();
  expect(loaded()).toBeNull();
  // Someone who comes back starts from nothing, whatever was on the screen before.
  joinAsHero(host, master);
  expect(loaded()).toBeNull();
});
