import { Container, Sprite, Texture } from 'pixi.js';
import type { Camera } from '@shared/camera';
import { assetUrl } from '@shared/assets';
import type { Size } from '@shared/geometry';

import {
  baseLevelOf,
  computeVisibleTiles,
  parentTile,
  TILE_SIZE,
  tileKey,
  worldUnitsPerPixel,
  type TileAddress,
} from '@shared/tiles';
import { TileCache } from './tile-cache';

interface LoadedTile {
  readonly bytes: number;
  readonly sprite: Sprite;
}

export interface TileStats {
  readonly level: number;
  /** Tiles of the current view that are not on screen yet. */
  readonly pending: number;
  readonly cacheBytes: number;
}

const BYTES_PER_PIXEL = 4;
const MEGABYTE = 1024 ** 2;
const CACHE_BUDGET = 256 * MEGABYTE;
const PARALLEL_LOADS = 8;
const MAX_ATTEMPTS = 3;

async function loadBitmap(url: string, signal: AbortSignal): Promise<ImageBitmap> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return createImageBitmap(await response.blob());
}

export interface TiledMap extends Size {
  readonly mapId: string;
}

/** Draws the part of one map that the camera sees and keeps the rest out of memory. */
export class TileLayer {
  readonly container = new Container({ sortableChildren: true });
  readonly #cache = new TileCache<LoadedTile>(CACHE_BUDGET, ({ sprite }) => {
    sprite.destroy({ texture: true, textureSource: true });
  });
  readonly #loading = new Map<string, AbortController>();
  readonly #failures = new Map<string, number>();
  #wanted: readonly TileAddress[] = [];
  #level = 0;
  #destroyed = false;

  constructor(
    private readonly map: TiledMap,
    private readonly onChange: () => void,
  ) {}

  get stats(): TileStats {
    return {
      level: this.#level,
      pending: this.#wanted.filter((tile) => this.#isMissing(tileKey(tile))).length,
      cacheBytes: this.#cache.bytes,
    };
  }

  update(camera: Camera, viewport: Size, pixelRatio: number): void {
    const { level, tiles } = computeVisibleTiles(camera, viewport, this.map, pixelRatio);
    // The whole map in one tile: loaded first and never dropped, so there is always a backdrop.
    const base: TileAddress = { level: baseLevelOf(this.map), column: 0, row: 0 };
    this.#level = level;
    this.#wanted = [base, ...tiles];

    const wantedKeys = new Set(this.#wanted.map(tileKey));
    this.#loading.forEach((controller, key) => {
      if (!wantedKeys.has(key)) controller.abort();
    });

    const shown = new Set(
      this.#wanted.map((tile) => this.#bestAvailable(tile)).filter((key) => key !== undefined),
    );
    this.container.children.forEach((child) => {
      child.visible = shown.has(child.label);
    });
    shown.forEach((key) => this.#cache.use(key));
    this.#cache.trim(shown);
    this.#loadNext();
  }

  /** After the fog has moved, tiles that the host used to refuse may be available. */
  retry(): void {
    this.#failures.clear();
  }

  destroy(): void {
    this.#destroyed = true;
    this.#loading.forEach((controller) => {
      controller.abort();
    });
    this.#cache.clear();
    this.container.destroy({ children: true });
  }

  /** The tile itself, or the nearest coarser one that covers the same place. */
  #bestAvailable(tile: TileAddress): string | undefined {
    const key = tileKey(tile);
    if (this.#cache.has(key)) return key;
    return tile.level > baseLevelOf(this.map) ? this.#bestAvailable(parentTile(tile)) : undefined;
  }

  #isMissing(key: string): boolean {
    return !this.#cache.has(key) && (this.#failures.get(key) ?? 0) < MAX_ATTEMPTS;
  }

  #loadNext(): void {
    this.#wanted
      .filter((tile) => this.#isMissing(tileKey(tile)) && !this.#loading.has(tileKey(tile)))
      .slice(0, Math.max(0, PARALLEL_LOADS - this.#loading.size))
      .forEach((tile) => void this.#load(tile));
  }

  async #load(tile: TileAddress): Promise<void> {
    const key = tileKey(tile);
    const controller = new AbortController();
    this.#loading.set(key, controller);
    try {
      const bitmap = await loadBitmap(
        assetUrl({ kind: 'tile', mapId: this.map.mapId, tile }),
        controller.signal,
      );
      if (controller.signal.aborted) {
        bitmap.close();
      } else {
        this.#show(tile, bitmap);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        console.warn(`Tile ${key} is not available`, error);
        this.#failures.set(key, (this.#failures.get(key) ?? 0) + 1);
      }
    } finally {
      this.#loading.delete(key);
      if (!this.#destroyed) this.onChange();
    }
  }

  #show(tile: TileAddress, bitmap: ImageBitmap): void {
    const units = worldUnitsPerPixel(this.map, tile.level);
    const sprite = new Sprite(Texture.from(bitmap));
    sprite.label = tileKey(tile);
    sprite.position.set(tile.column * TILE_SIZE * units, tile.row * TILE_SIZE * units);
    sprite.scale.set(units);
    sprite.zIndex = tile.level;
    this.container.addChild(sprite);
    this.#cache.add(sprite.label, {
      bytes: bitmap.width * bitmap.height * BYTES_PER_PIXEL,
      sprite,
    });
  }
}
