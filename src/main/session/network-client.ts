import { WebSocket } from 'ws';
import {
  PROTOCOL_VERSION,
  ServerMessageSchema,
  type ClientMessage,
  type Hello,
  type Refusal,
  type ServerMessage,
} from '@shared/game/protocol';
import { ASSET_TOKEN_HEADER, IMAGE_UPLOAD_PATH, SOCKET_PATH } from './network-server';
import { z } from 'zod';

export type ClientStatus =
  | { readonly status: 'connecting' }
  | { readonly status: 'waiting' }
  | { readonly status: 'connected' }
  /** The connection dropped after it had worked; the client keeps trying by itself. */
  | { readonly status: 'reconnecting' }
  | { readonly status: 'failed'; readonly reason: Refusal | 'unreachable' };

export interface NetworkClientOptions {
  readonly address: string;
  readonly port: number;
  readonly code: string;
  readonly name: string;
  readonly key: string;
  readonly onMessage: (message: ServerMessage) => void;
  readonly onStatus: (status: ClientStatus) => void;
}

const HANDSHAKE_TIMEOUT_MS = 8000;
const FIRST_RETRY_MS = 500;
const LONGEST_RETRY_MS = 8000;
/** The host pings every 10 seconds, so a longer silence means that the line is dead. */
const SILENCE_LIMIT_MS = 25_000;

const UploadAnswer = z.object({ id: z.string() });

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    // Not JSON: reported together with every other message that fails validation.
    return undefined;
  }
};

/** A player's side of the network: reconnects by itself and fetches pictures from the host. */
export class NetworkClient {
  #socket: WebSocket | undefined;
  #assetToken = '';
  #wasConnected = false;
  #closed = false;
  #retryDelay = FIRST_RETRY_MS;
  #retryTimer: NodeJS.Timeout | undefined;
  #silenceTimer: NodeJS.Timeout | undefined;

  constructor(private readonly options: NetworkClientOptions) {
    this.#connect();
  }

  send(message: ClientMessage): void {
    if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send(JSON.stringify(message));
  }

  close(): void {
    this.#closed = true;
    clearTimeout(this.#retryTimer);
    clearTimeout(this.#silenceTimer);
    this.#socket?.close();
  }

  /** Cuts the line without a goodbye; the client then behaves as after any other failure. */
  dropConnection(): void {
    this.#socket?.terminate();
  }

  async fetchAsset(path: string): Promise<Uint8Array | undefined> {
    const response = await fetch(this.#url('http', `/${path}`), {
      headers: { [ASSET_TOKEN_HEADER]: this.#assetToken },
    });
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
  }

  /** Returns the id under which everyone can now see the picture. */
  async uploadImage(data: Uint8Array<ArrayBuffer>): Promise<string> {
    const response = await fetch(this.#url('http', IMAGE_UPLOAD_PATH), {
      method: 'POST',
      headers: { [ASSET_TOKEN_HEADER]: this.#assetToken },
      body: data,
    });
    if (!response.ok) throw new Error(`The host answered ${response.status} to a picture`);
    return UploadAnswer.parse(await response.json()).id;
  }

  #url(scheme: 'http' | 'ws', path: string): string {
    return `${scheme}://${this.options.address}:${this.options.port}${path}`;
  }

  #connect(): void {
    const { code, name, key, onStatus } = this.options;
    onStatus({ status: this.#wasConnected ? 'reconnecting' : 'connecting' });
    const socket = new WebSocket(this.#url('ws', SOCKET_PATH), {
      handshakeTimeout: HANDSHAKE_TIMEOUT_MS,
    });
    this.#socket = socket;
    socket.on('open', () => {
      const hello: Hello = { type: 'hello', version: PROTOCOL_VERSION, code, name, key };
      socket.send(JSON.stringify(hello));
      this.#watchSilence(socket);
    });
    socket.on('ping', () => {
      this.#watchSilence(socket);
    });
    socket.on('message', (data) => {
      this.#watchSilence(socket);
      // ws delivers text frames as a Buffer unless configured otherwise.
      this.#receive((data as Buffer).toString('utf8'));
    });
    socket.on('error', (error) => {
      console.warn('No connection with the host', error.message);
    });
    socket.on('close', () => {
      clearTimeout(this.#silenceTimer);
      this.#retry();
    });
  }

  #watchSilence(socket: WebSocket): void {
    clearTimeout(this.#silenceTimer);
    this.#silenceTimer = setTimeout(() => {
      socket.terminate();
    }, SILENCE_LIMIT_MS);
  }

  #receive(text: string): void {
    const parsed = ServerMessageSchema.safeParse(parseJson(text));
    if (!parsed.success) {
      console.error('The host sent something unreadable', parsed.error);
      return;
    }
    const message = parsed.data;
    if (message.type === 'refused') {
      this.close();
      this.options.onStatus({ status: 'failed', reason: message.reason });
      return;
    }
    if (message.type === 'waiting') {
      this.#wasConnected = true;
      this.options.onStatus({ status: 'waiting' });
    }
    if (message.type === 'welcome') {
      this.#wasConnected = true;
      this.#retryDelay = FIRST_RETRY_MS;
      this.#assetToken = message.assetToken;
      this.options.onStatus({ status: 'connected' });
    }
    this.options.onMessage(message);
  }

  #retry(): void {
    if (this.#closed) return;
    if (!this.#wasConnected) {
      this.close();
      this.options.onStatus({ status: 'failed', reason: 'unreachable' });
      return;
    }
    this.options.onStatus({ status: 'reconnecting' });
    this.#retryTimer = setTimeout(() => {
      this.#connect();
    }, this.#retryDelay);
    this.#retryDelay = Math.min(LONGEST_RETRY_MS, this.#retryDelay * 2);
  }
}
