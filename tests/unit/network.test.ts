import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { assetPath, parseAssetPath } from '@shared/assets';
import { applyChanges } from '@shared/game/changes';
import type { GameState } from '@shared/game/state';
import { importMap } from '../../src/main/map-import';
import { readMap } from '../../src/main/map-library';
import { NetworkClient, type ClientStatus } from '../../src/main/session/network-client';
import {
  ASSET_TOKEN_HEADER,
  startNetworkServer,
  type NetworkServer,
} from '../../src/main/session/network-server';
import { SessionHost, type Connection } from '../../src/main/session/session-host';
import { MASTER, play, tavern, testEnvironment } from './game-fixtures';

const IMAGE_ID = 'c'.repeat(64);

describe('a game over the network', () => {
  let directory = '';
  let host: SessionHost;
  let server: NetworkServer;
  let master: Connection;
  let mapId = '';
  const clients: NetworkClient[] = [];
  const saveImage = vi.fn(() => Promise.resolve(IMAGE_ID));

  interface Player {
    readonly client: NetworkClient;
    readonly statuses: ClientStatus[];
    state: GameState | undefined;
  }

  const joinAs = (name: string, code = server.code): Player => {
    const statuses: ClientStatus[] = [];
    const player: { state: GameState | undefined } = { state: undefined };
    const client = new NetworkClient({
      address: '127.0.0.1',
      port: server.port,
      code,
      name,
      key: `secret key of ${name}`,
      onStatus: (status) => statuses.push(status),
      onMessage: (message) => {
        if (message.type === 'welcome') player.state = message.state;
        if (message.type === 'changes' && player.state) {
          player.state = applyChanges(player.state, message.changes);
        }
      },
    });
    clients.push(client);
    return Object.assign(player, { client, statuses });
  };

  const command = (value: object): void => {
    master.receive({ type: 'command', requestId: 'r', command: value });
  };

  const letIn = async (name: string): Promise<string> => {
    const find = (): string | undefined =>
      Object.values(host.state.players).find((player) => player.name === name)?.id;
    await vi.waitFor(() => {
      expect(find()).toBeDefined();
    });
    const id = find() ?? '';
    command({ type: 'player.accept', id });
    return id;
  };

  const lastStatus = ({ statuses }: Player): ClientStatus | undefined => statuses.at(-1);

  const listen = (port: number): Promise<NetworkServer> =>
    startNetworkServer({
      host,
      port,
      assetsDirectory: directory,
      readMap: (id) => readMap(join(directory, 'maps'), id),
      saveImage,
    });

  beforeEach(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    directory = await mkdtemp(join(tmpdir(), 'maptool-lite-net-'));
    await mkdir(join(directory, 'maps'));
    const source = join(directory, 'map.png');
    await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#a08a6a' } })
      .png()
      .toFile(source);
    mapId = (await importMap(source, join(directory, 'maps'))).id;
    const state = tavern();
    const scene = state.scenes['tavern'];
    if (!scene) throw new Error('The test tavern has no scene');
    host = new SessionHost({
      state: {
        ...state,
        scenes: { ...state.scenes, tavern: { ...scene, mapId, width: 2000, height: 1000 } },
      },
      save: () => undefined,
      environment: testEnvironment(),
      masterName: 'Мастер',
    });
    master = host.connectMaster({ send: () => undefined, disconnect: () => undefined });
    server = await listen(0);
  });

  afterEach(async () => {
    clients.splice(0).forEach((client) => {
      client.close();
    });
    await server.close();
    await rm(directory, { recursive: true });
    vi.restoreAllMocks();
    saveImage.mockClear();
  });

  test('two players join, one moves and the other sees it', async () => {
    const [vera, gleb] = [joinAs('Вера'), joinAs('Глеб')];
    const veraId = await letIn('Вера');
    await letIn('Глеб');
    command({ type: 'token.update', ids: ['hero'], patch: { ownerId: veraId } });
    await vi.waitFor(() => {
      expect(vera.state?.tokens['hero']?.ownerId).toBe(veraId);
    });
    vera.client.send({
      type: 'command',
      requestId: 'move',
      command: { type: 'token.move', moves: [{ id: 'hero', x: 64, y: 32 }] },
    });
    await vi.waitFor(() => {
      expect(gleb.state?.tokens['hero']).toMatchObject({ x: 64, y: 32 });
    });
    expect(JSON.stringify(gleb.state)).not.toContain('assassin');
  });

  test('a wrong code is refused after a pause and the game never hears of it', async () => {
    const stranger = joinAs('Чужой', '000000');
    await vi.waitFor(
      () => {
        expect(lastStatus(stranger)).toEqual({ status: 'failed', reason: 'wrongCode' });
      },
      { timeout: 3000 },
    );
    expect(Object.values(host.state.players).map(({ name }) => name)).not.toContain('Чужой');
  });

  test('an address where nobody plays is reported at once', async () => {
    await server.close();
    const lost = joinAs('Вера');
    await vi.waitFor(() => {
      expect(lastStatus(lost)).toEqual({ status: 'failed', reason: 'unreachable' });
    });
    server = await listen(0);
  });

  test('gives up when the host has started a new game with another code', async () => {
    const vera = joinAs('Вера');
    const id = await letIn('Вера');
    await vi.waitFor(() => {
      expect(lastStatus(vera)?.status).toBe('connected');
    });
    const { port } = server;
    await server.close();
    await vi.waitFor(() => {
      expect(lastStatus(vera)?.status).toBe('reconnecting');
    });
    expect(host.state.players[id]?.online).toBe(false);
    host = new SessionHost({
      state: play(host.state, MASTER, {
        type: 'token.move',
        moves: [{ id: 'goblin', x: 77, y: 77 }],
      }),
      save: () => undefined,
      environment: testEnvironment(),
      masterName: 'Мастер',
    });
    server = await listen(port);
    // The code of the new server differs, so the old one must be refused rather than retried.
    await vi.waitFor(
      () => {
        expect(lastStatus(vera)).toEqual({ status: 'failed', reason: 'wrongCode' });
      },
      { timeout: 5000 },
    );
  });

  test('survives a cable pulled out for a moment', async () => {
    const vera = joinAs('Вера');
    await letIn('Вера');
    await vi.waitFor(() => {
      expect(lastStatus(vera)?.status).toBe('connected');
    });
    command({ type: 'token.move', moves: [{ id: 'goblin', x: 5, y: 5 }] });
    vera.client.dropConnection();
    await vi.waitFor(() => {
      expect(vera.statuses.map(({ status }) => status)).toContain('reconnecting');
    });
    command({ type: 'token.move', moves: [{ id: 'goblin', x: 99, y: 99 }] });
    await vi.waitFor(
      () => {
        expect(lastStatus(vera)?.status).toBe('connected');
        expect(vera.state?.tokens['goblin']?.x).toBe(99);
      },
      { timeout: 5000 },
    );
  });

  test('tiles: only for those inside, only of the shown map, only where the fog is lifted', async () => {
    const vera = joinAs('Вера');
    await letIn('Вера');
    await vi.waitFor(() => {
      expect(vera.state).toBeDefined();
    });
    const tile = (column: number): string =>
      assetPath({ kind: 'tile', mapId, tile: { level: 11, column, row: 0 } });
    expect((await vera.client.fetchAsset(tile(0)))?.length).toBeGreaterThan(0);
    const url = `http://127.0.0.1:${server.port}`;
    expect((await fetch(`${url}/${tile(0)}`)).status).toBe(403);
    expect((await fetch(`${url}/maps/${mapId}/map.json`)).status).toBe(404);
    expect((await fetch(`${url}/maps/${mapId}/original.png`)).status).toBe(404);
    expect(
      (await fetch(`${url}/${tile(0)}`, { headers: { [ASSET_TOKEN_HEADER]: 'guess' } })).status,
    ).toBe(403);

    command({ type: 'scene.update', id: 'tavern', patch: { fogEnabled: true } });
    command({
      type: 'fog.draw',
      id: 'opening',
      sceneId: 'tavern',
      shape: {
        kind: 'rectangle',
        operation: 'reveal',
        from: { x: 1600, y: 100 },
        to: { x: 1700, y: 200 },
      },
    });
    expect(await vera.client.fetchAsset(tile(0))).toBeUndefined();
    expect((await vera.client.fetchAsset(tile(3)))?.length).toBeGreaterThan(0);
    command({ type: 'scene.activate', id: 'dungeon' });
    expect(await vera.client.fetchAsset(tile(3))).toBeUndefined();
  });

  test('pictures can be sent by a player but not by a stranger or without limit', async () => {
    const vera = joinAs('Вера');
    await letIn('Вера');
    await vi.waitFor(() => {
      expect(vera.state).toBeDefined();
    });
    expect(await vera.client.uploadImage(new Uint8Array([1, 2, 3]))).toBe(IMAGE_ID);
    expect(saveImage).toHaveBeenCalledOnce();
    const url = `http://127.0.0.1:${server.port}/images`;
    expect((await fetch(url, { method: 'POST', body: 'x' })).status).toBe(403);
    await expect(vera.client.uploadImage(new Uint8Array(11 * 1024 ** 2))).rejects.toThrow();
    expect(saveImage).toHaveBeenCalledOnce();
  });

  test('garbage and silence do not bring the host down', async () => {
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}/session`);
    const closed = new Promise<void>((resolve) => {
      socket.on('close', () => {
        resolve();
      });
    });
    socket.on('open', () => {
      socket.send('{{{');
    });
    await closed;
    await new Promise<void>((resolve) => {
      const raw = connect(server.port, '127.0.0.1', () => {
        raw.end('NOT HTTP AT ALL\r\n\r\n');
      });
      raw.on('error', () => undefined);
      raw.on('close', () => {
        resolve();
      });
      raw.resume();
    });
    const vera = joinAs('Вера');
    await letIn('Вера');
    await vi.waitFor(() => {
      expect(vera.state).toBeDefined();
    });
  });

  test('an occupied port is reported instead of crashing', async () => {
    await expect(listen(server.port)).rejects.toMatchObject({ code: 'EADDRINUSE' });
  });
});

describe('asset addresses', () => {
  const id = 'a'.repeat(64);

  test.each([
    { path: `maps/${id}/thumbnail.webp` },
    { path: `maps/${id}/tiles_files/12/3_4.webp` },
    { path: `images/${id}.webp` },
  ])('$path is read and written the same way', ({ path }) => {
    const asset = parseAssetPath(path);
    expect(asset && assetPath(asset)).toBe(path);
  });

  test.each([
    { path: '' },
    { path: `maps/${id}/map.json` },
    { path: `maps/../${id}/thumbnail.webp` },
    { path: `maps/${id}/tiles_files/12/../../map.json` },
    { path: `maps/${id}/tiles_files/12/3_4.webp/x` },
    { path: `images/${id}.webp/..` },
    { path: 'images/short.webp' },
    { path: `images/${id}` },
    { path: `campaigns/${id}.webp` },
  ])('refuses "$path"', ({ path }) => {
    expect(parseAssetPath(path)).toBeUndefined();
  });
});
