import { randomInt, randomUUID } from 'node:crypto';
import type {
  HostAddress,
  InvitationResult,
  JoinRequest,
  RestorePoint,
  SessionStatus,
} from '@shared/campaigns';
import type { ClientMessage, ServerMessage } from '@shared/game/protocol';
import type { GameState } from '@shared/game/state';
import type { MapInfo } from '@shared/maps';
import { hasErrorCode } from '../errors';
import type { AssetSource } from './asset-source';
import { cachedAssets, localAssets } from './asset-source';
import type { CampaignStore } from './campaign-store';
import { NetworkClient } from './network-client';
import { startNetworkServer, type NetworkServer } from './network-server';
import { SessionHost } from './session-host';

/** What the window hears from a running game. */
export interface SessionListener {
  readonly onMessage: (message: ServerMessage) => void;
  readonly onStatus: (status: SessionStatus) => void;
}

/** A game as the window sees it, the same for the Master and for a player. */
export interface GameSession {
  readonly send: (message: unknown) => void;
  readonly assets: AssetSource;
  readonly saveImage: (data: Uint8Array<ArrayBuffer>) => Promise<string>;
  readonly close: () => Promise<void>;
}

export interface HostedSession extends GameSession {
  readonly state: () => GameState;
  readonly invite: () => Promise<InvitationResult>;
  readonly stopInviting: () => Promise<void>;
  readonly restorePoints: () => readonly RestorePoint[];
  readonly addRestorePoint: (name: string) => void;
  readonly openRestorePoint: (id: number) => void;
}

interface HostOptions {
  readonly store: CampaignStore;
  readonly state: GameState;
  readonly masterName: string;
  readonly assetsDirectory: string;
  readonly readMap: (id: string) => Promise<MapInfo | undefined>;
  readonly saveImage: (data: Uint8Array) => Promise<string>;
  readonly code: string;
  readonly port: number;
  readonly addresses: () => readonly HostAddress[];
  readonly listener: SessionListener;
}

const PORT_BUSY = 'EADDRINUSE';

export function hostGame(options: HostOptions): HostedSession {
  const { store, listener, assetsDirectory, code } = options;
  let server: NetworkServer | undefined;
  // Every evening starts with a way back to how it began.
  store.addRestorePoint(options.state, '', true);
  const host = new SessionHost({
    state: options.state,
    masterName: options.masterName,
    save: (changes, next) => {
      store.append(changes, next);
    },
    environment: {
      now: Date.now,
      random: (sides) => randomInt(1, sides + 1),
      newId: randomUUID,
    },
  });
  const master = host.connectMaster({
    send: listener.onMessage,
    disconnect: () => undefined,
  });
  listener.onStatus({ status: 'connected' });

  const stopInviting = async (): Promise<void> => {
    const closing = server;
    server = undefined;
    host.endForPlayers();
    await closing?.close();
  };

  return {
    send: master.receive,
    assets: localAssets(assetsDirectory),
    saveImage: options.saveImage,
    state: () => host.state,
    invite: async () => {
      try {
        server ??= await startNetworkServer({
          host,
          code,
          port: options.port,
          assetsDirectory,
          readMap: options.readMap,
          saveImage: options.saveImage,
        });
        return { status: 'open', code, port: server.port, addresses: options.addresses() };
      } catch (error) {
        console.error('The game could not be opened to the network', error);
        return {
          status: 'failed',
          reason: hasErrorCode(error, PORT_BUSY) ? 'portBusy' : 'unknown',
        };
      }
    },
    stopInviting,
    restorePoints: () => store.listRestorePoints(),
    addRestorePoint: (name) => {
      store.addRestorePoint(host.state, name, false);
    },
    openRestorePoint: (id) => {
      const state = store.readRestorePoint(id);
      // Going back must itself be possible to take back.
      store.addRestorePoint(host.state, '', true);
      host.replaceState(state);
    },
    close: async () => {
      await stopInviting();
      store.finish(host.state);
    },
  };
}

interface JoinOptions extends Omit<JoinRequest, 'address'> {
  readonly address: string;
  readonly port: number;
  readonly key: string;
  readonly cacheDirectory: string;
  readonly listener: SessionListener;
}

export function joinGame(options: JoinOptions): GameSession {
  const { address, port, code, name, key, listener } = options;
  const client = new NetworkClient({
    address,
    port,
    code,
    name,
    key,
    onMessage: listener.onMessage,
    onStatus: listener.onStatus,
  });
  return {
    // The window sends only what the protocol describes; the host checks it anyway.
    send: (message) => {
      client.send(message as ClientMessage);
    },
    assets: cachedAssets(options.cacheDirectory, (path) => client.fetchAsset(path)),
    saveImage: (data) => client.uploadImage(data),
    close: () => {
      client.close();
      return Promise.resolve();
    },
  };
}
