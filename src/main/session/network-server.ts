import { randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { parseAssetPath, type AssetAddress } from '@shared/assets';
import type { Area } from '@shared/game/fog';
import { HelloSchema, type ServerMessage } from '@shared/game/protocol';
import type { MapInfo } from '@shared/maps';
import { TILE_SIZE, worldUnitsPerPixel } from '@shared/tiles';
import { FileErrorCode, hasErrorCode } from '../errors';
import type { Connection, SessionHost } from './session-host';

export interface NetworkServerOptions {
  readonly host: SessionHost;
  readonly port: number;
  /** Folder that holds `maps/` and `images/`. */
  readonly assetsDirectory: string;
  readonly readMap: (id: string) => Promise<MapInfo | undefined>;
  readonly saveImage: (data: Uint8Array) => Promise<string>;
}

export interface NetworkServer {
  readonly port: number;
  readonly code: string;
  readonly close: () => Promise<void>;
}

export const ASSET_TOKEN_HEADER = 'x-maptool-token';
export const SOCKET_PATH = '/session';
export const IMAGE_UPLOAD_PATH = '/images';

const HttpStatus = {
  Ok: 200,
  BadRequest: 400,
  Forbidden: 403,
  NotFound: 404,
  TooLarge: 413,
  Failed: 500,
} as const;
const MEGABYTE = 1024 ** 2;
const MAX_MESSAGE = 4 * MEGABYTE;
export const MAX_IMAGE_UPLOAD = 10 * MEGABYTE;
const HELLO_TIMEOUT_MS = 10_000;
/** Makes guessing the six-digit code hopeless without bothering someone who mistyped it. */
const WRONG_CODE_DELAY_MS = 1000;
const HEARTBEAT_MS = 10_000;
const CODE_RANGE = { min: 100_000, max: 1_000_000 } as const;

const tokenOf = ({ headers }: IncomingMessage): string => {
  const token = headers[ASSET_TOKEN_HEADER];
  return typeof token === 'string' ? token : '';
};

const areaOf = (map: MapInfo, asset: Extract<AssetAddress, { kind: 'tile' }>): Area => {
  const span = TILE_SIZE * worldUnitsPerPixel(map, asset.tile.level);
  const { column, row } = asset.tile;
  return {
    left: column * span,
    top: row * span,
    right: Math.min(map.width, (column + 1) * span),
    bottom: Math.min(map.height, (row + 1) * span),
  };
};

const toText = (data: RawData): string =>
  Array.isArray(data)
    ? Buffer.concat(data).toString('utf8')
    : Buffer.from(data as Buffer).toString('utf8'); // ws gives a Buffer unless asked for ArrayBuffers

const parseMessage = (data: RawData): unknown => {
  try {
    return JSON.parse(toText(data));
  } catch {
    // Not JSON: treated like any other message that makes no sense.
    return undefined;
  }
};

async function readBody(request: IncomingMessage, limit: number): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const piece = chunk as Buffer; // no encoding is set on the request, so chunks are Buffers
    size += piece.length;
    if (size > limit) return undefined;
    chunks.push(piece);
  }
  return Buffer.concat(chunks);
}

/** Opens a game to the network: one port serves both the messages and the pictures. */
export async function startNetworkServer(options: NetworkServerOptions): Promise<NetworkServer> {
  const { host, assetsDirectory } = options;
  const code = String(randomInt(CODE_RANGE.min, CODE_RANGE.max));

  const isAllowed = async (asset: AssetAddress, token: string): Promise<boolean> => {
    if (asset.kind === 'image') return host.canUseImages(token);
    if (asset.kind === 'thumbnail' || !host.canReadMap(token, asset.mapId, undefined)) return false;
    const map = await options.readMap(asset.mapId);
    return map !== undefined && host.canReadMap(token, asset.mapId, areaOf(map, asset));
  };

  const sendAsset = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const path = new URL(request.url ?? '/', 'http://host').pathname.slice(1);
    const asset = parseAssetPath(path);
    if (!asset || !(await isAllowed(asset, tokenOf(request)))) {
      response.writeHead(asset ? HttpStatus.Forbidden : HttpStatus.NotFound).end();
      return;
    }
    try {
      const file = await readFile(join(assetsDirectory, path));
      response.writeHead(HttpStatus.Ok, { 'content-type': 'image/webp' }).end(file);
    } catch (error) {
      if (!hasErrorCode(error, FileErrorCode.Missing)) throw error;
      response.writeHead(HttpStatus.NotFound).end();
    }
  };

  const receiveImage = async (
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> => {
    if (!host.canUseImages(tokenOf(request))) {
      response.writeHead(HttpStatus.Forbidden).end();
      return;
    }
    const body = await readBody(request, MAX_IMAGE_UPLOAD);
    if (!body) {
      response.writeHead(HttpStatus.TooLarge, { connection: 'close' }).end();
      return;
    }
    try {
      const id = await options.saveImage(body);
      response
        .writeHead(HttpStatus.Ok, { 'content-type': 'application/json' })
        .end(JSON.stringify({ id }));
    } catch (error) {
      console.warn('A picture from a player was not accepted', error);
      response.writeHead(HttpStatus.BadRequest).end();
    }
  };

  const answer = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    try {
      const isUpload = request.method === 'POST' && request.url === IMAGE_UPLOAD_PATH;
      await (isUpload ? receiveImage(request, response) : sendAsset(request, response));
    } catch (error) {
      console.error('A request from a player failed', error);
      if (!response.headersSent) response.writeHead(HttpStatus.Failed);
      response.end();
    }
  };

  const server = createServer((request, response) => void answer(request, response));
  const sockets = new WebSocketServer({ server, path: SOCKET_PATH, maxPayload: MAX_MESSAGE });
  // Without a listener the same error is thrown a second time; `listen` below reports it properly.
  sockets.on('error', () => undefined);
  sockets.on('connection', (socket) => {
    greet(socket, host, code);
  });
  const stopHeartbeat = keepAlive(sockets);
  await listen(server, options.port);

  const address = server.address();
  return {
    port: typeof address === 'object' && address ? address.port : options.port,
    code,
    close: async () => {
      stopHeartbeat();
      sockets.clients.forEach((socket) => {
        socket.close();
      });
      server.closeAllConnections();
      await new Promise<void>((resolve) => {
        sockets.close(() => {
          server.close(() => {
            resolve();
          });
        });
      });
    },
  };
}

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    // All interfaces: the same game is then reachable over Radmin VPN and the home network.
    server.listen(port, '0.0.0.0', () => {
      server.off('error', reject);
      server.on('error', (error) => {
        console.error('Network server', error);
      });
      resolve();
    });
  });
}

/** The first message must be a greeting with the right code; until then nothing else is heard. */
function greet(socket: WebSocket, host: SessionHost, code: string): void {
  let connection: Connection | undefined;
  const send = (message: ServerMessage): void => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };
  const disconnect = (): void => {
    socket.close();
  };
  const silence = setTimeout(disconnect, HELLO_TIMEOUT_MS);

  const enter = (raw: unknown): void => {
    clearTimeout(silence);
    const hello = HelloSchema.safeParse(raw);
    if (!hello.success) {
      disconnect();
      return;
    }
    if (hello.data.code !== code) {
      setTimeout(() => {
        send({ type: 'refused', reason: 'wrongCode' });
        disconnect();
      }, WRONG_CODE_DELAY_MS);
      return;
    }
    connection = host.connectPlayer(hello.data, { send, disconnect });
  };

  let greeted = false;
  socket.on('message', (data) => {
    const raw = parseMessage(data);
    if (greeted) {
      connection?.receive(raw);
      return;
    }
    greeted = true;
    enter(raw);
  });
  socket.on('error', (error) => {
    console.warn('Connection with a player broke', error);
  });
  socket.on('close', () => {
    clearTimeout(silence);
    connection?.close();
  });
}

/** Notices players whose connection died without saying goodbye, as when a VPN drops. */
function keepAlive(sockets: WebSocketServer): () => void {
  const silent = new WeakSet<WebSocket>();
  sockets.on('connection', (socket) => {
    socket.on('pong', () => silent.delete(socket));
  });
  const timer = setInterval(() => {
    sockets.clients.forEach((socket) => {
      if (silent.has(socket)) {
        socket.terminate();
        return;
      }
      silent.add(socket);
      socket.ping();
    });
  }, HEARTBEAT_MS);
  return () => {
    clearInterval(timer);
  };
}
