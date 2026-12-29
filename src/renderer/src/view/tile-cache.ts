export interface CacheEntry {
  readonly bytes: number;
}

/** Least-recently-used store with a byte budget. Entries in use are never evicted. */
export class TileCache<TEntry extends CacheEntry> {
  // A Map iterates in insertion order; re-inserting on use keeps the oldest entry first.
  readonly #entries = new Map<string, TEntry>();
  #bytes = 0;

  constructor(
    readonly budget: number,
    private readonly release: (entry: TEntry) => void,
  ) {}

  get bytes(): number {
    return this.#bytes;
  }

  has(key: string): boolean {
    return this.#entries.has(key);
  }

  /** Returns the entry and marks it as just used. */
  use(key: string): TEntry | undefined {
    const entry = this.#entries.get(key);
    if (!entry) return undefined;
    this.#entries.delete(key);
    this.#entries.set(key, entry);
    return entry;
  }

  add(key: string, entry: TEntry): void {
    this.#remove(key);
    this.#entries.set(key, entry);
    this.#bytes += entry.bytes;
  }

  /** Drops the oldest entries until the budget is met, skipping `inUse`. */
  trim(inUse: ReadonlySet<string>): void {
    [...this.#entries.keys()]
      .filter((key) => !inUse.has(key))
      .forEach((key) => {
        if (this.#bytes > this.budget) this.#remove(key);
      });
  }

  clear(): void {
    [...this.#entries.keys()].forEach((key) => {
      this.#remove(key);
    });
  }

  #remove(key: string): void {
    const entry = this.#entries.get(key);
    if (!entry) return;
    this.#entries.delete(key);
    this.#bytes -= entry.bytes;
    this.release(entry);
  }
}
