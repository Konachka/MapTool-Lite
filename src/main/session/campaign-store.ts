import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { CampaignProblem, RestorePoint } from '@shared/campaigns';
import { applyChanges, ChangeSchema, type Change } from '@shared/game/changes';
import { repairState } from '@shared/game/repair-state';
import { CAMPAIGN_KEY, GameStateSchema, type GameState } from '@shared/game/state';

/**
 * 2 added the library of creatures and the battle, 3 the drawings and the curtain, 4 the
 * areas of spells and the pictures to show. The defaults of the new fields are all the migration they need.
 */
export const CAMPAIGN_FORMAT = 4;

export class CampaignStoreError extends Error {
  override readonly name = 'CampaignStoreError';

  constructor(
    readonly reason: CampaignProblem,
    options?: ErrorOptions,
  ) {
    super(`Campaign cannot be opened: ${reason}`, options);
  }
}

export interface CampaignSummary {
  readonly name: string;
  readonly updatedAt: number;
  readonly mapId: string | null;
}

const SNAPSHOT_EVERY = 200;
const KEPT_AUTOMATIC_POINTS = 10;
const NO_REVISION = 0;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS snapshot (
    id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, state TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS changes (revision INTEGER PRIMARY KEY, changes TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS restore_points (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, at INTEGER NOT NULL,
    automatic INTEGER NOT NULL, state TEXT NOT NULL
  );
`;

const SnapshotRow = z.object({ revision: z.number(), state: z.string() });
const ChangesRow = z.object({ revision: z.number(), changes: z.string() });
const StateRow = z.object({ state: z.string() });
const MetaRow = z.object({ value: z.string() });
const PointRow = z.object({
  id: z.number(),
  name: z.string(),
  at: z.number(),
  automatic: z.number(),
});
const SummarySchema = z.object({
  name: z.string(),
  updatedAt: z.number(),
  mapId: z.string().nullable(),
});

const summaryOf = (state: GameState, updatedAt: number): CampaignSummary => {
  const campaign = state.campaign[CAMPAIGN_KEY];
  const scene = campaign?.activeSceneId ? state.scenes[campaign.activeSceneId] : undefined;
  return { name: campaign?.name ?? '', updatedAt, mapId: scene?.mapId ?? null };
};

const SQLITE_BUSY = 5;

/** Says why a campaign file did not open. */
export const problemOf = (error: unknown): CampaignProblem => {
  if (error instanceof CampaignStoreError) return error.reason;
  const isBusy = error instanceof Error && 'errcode' in error && error.errcode === SQLITE_BUSY;
  return isBusy ? 'busy' : 'damaged';
};

const readMeta = (database: DatabaseSync, key: string): string | undefined => {
  const row = database.prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return row ? MetaRow.parse(row).value : undefined;
};

const checkFormat = (database: DatabaseSync): void => {
  const format = Number(readMeta(database, 'format') ?? CAMPAIGN_FORMAT);
  if (format > CAMPAIGN_FORMAT) throw new CampaignStoreError('newerVersion');
};

/** For the list of campaigns: reads one line of the file, not the game itself. */
export function readCampaignSummary(path: string): CampaignSummary {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    checkFormat(database);
    return SummarySchema.parse(JSON.parse(readMeta(database, 'summary') ?? 'null'));
  } finally {
    database.close();
  }
}

/** Older versions did not keep the conditions of a sheet and of its token the same. */
const mend = (state: GameState): GameState => {
  const campaign = state.campaign[CAMPAIGN_KEY];
  return campaign ? repairState(state, campaign) : state;
};

/** The latest state, and how far its journal has got since the snapshot. */
function readLatest(database: DatabaseSync): {
  readonly state: GameState;
  readonly revision: number;
  readonly pending: number;
} {
  const snapshot = SnapshotRow.parse(
    database.prepare('SELECT revision, state FROM snapshot WHERE id = 1').get(),
  );
  const rows = database
    .prepare('SELECT revision, changes FROM changes WHERE revision > ? ORDER BY revision')
    .all(snapshot.revision)
    .map((row) => ChangesRow.parse(row));
  const state = rows.reduce<GameState>(
    (current, { changes }) =>
      applyChanges(current, z.array(ChangeSchema).parse(JSON.parse(changes))),
    GameStateSchema.parse(JSON.parse(snapshot.state)),
  );
  return { state, revision: rows.at(-1)?.revision ?? snapshot.revision, pending: rows.length };
}

/** Looks into a campaign without starting it; the file stays as it is. */
export function readCampaignState(path: string): GameState {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    checkFormat(database);
    return mend(readLatest(database).state);
  } finally {
    database.close();
  }
}

/** One campaign on disk: a snapshot plus every change made since it was taken. */
export class CampaignStore {
  readonly #database: DatabaseSync;
  #revision = NO_REVISION;
  #pending = 0;

  private constructor(path: string) {
    this.#database = new DatabaseSync(path);
    try {
      // Exclusive: a second copy of the application must not write into the same campaign.
      this.#database.exec(
        'PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;',
      );
      this.#database.exec(SCHEMA);
    } catch (error) {
      this.#database.close();
      throw error;
    }
  }

  static create(path: string, state: GameState): CampaignStore {
    const store = new CampaignStore(path);
    store.#writeMeta('format', String(CAMPAIGN_FORMAT));
    store.#writeSnapshot(state);
    return store;
  }

  /** `recovered` means the latest state was unreadable and a restore point was used instead. */
  static open(path: string): {
    readonly store: CampaignStore;
    readonly state: GameState;
    readonly recovered: boolean;
  } {
    const store = CampaignStore.#connect(path);
    try {
      checkFormat(store.#database);
      const latest = store.#attempt(() => store.#readLatest());
      const found = latest ?? store.#attempt(() => store.#readNewestPoint());
      if (!found) throw new CampaignStoreError('damaged');
      const isOld = Number(readMeta(store.#database, 'format')) < CAMPAIGN_FORMAT;
      const state = isOld ? mend(found) : found;
      if (!latest || isOld) store.#writeSnapshot(state);
      // From here on the file may hold what an older version would not understand.
      store.#writeMeta('format', String(CAMPAIGN_FORMAT));
      return { store, state, recovered: !latest };
    } catch (error) {
      store.close();
      throw error;
    }
  }

  static #connect(path: string): CampaignStore {
    try {
      return new CampaignStore(path);
    } catch (error) {
      throw new CampaignStoreError(problemOf(error), { cause: error });
    }
  }

  append(changes: readonly Change[], next: GameState): void {
    this.#database
      .prepare('INSERT INTO changes (revision, changes) VALUES (?, ?)')
      .run(this.#revision + 1, JSON.stringify(changes));
    this.#revision += 1;
    this.#pending += 1;
    if (this.#pending >= SNAPSHOT_EVERY) this.#writeSnapshot(next);
  }

  addRestorePoint(state: GameState, name: string, automatic: boolean): void {
    this.#transaction(() => {
      this.#database
        .prepare('INSERT INTO restore_points (name, at, automatic, state) VALUES (?, ?, ?, ?)')
        .run(name, Date.now(), Number(automatic), JSON.stringify(state));
      this.#database
        .prepare(
          `DELETE FROM restore_points WHERE automatic = 1 AND id NOT IN (
             SELECT id FROM restore_points WHERE automatic = 1 ORDER BY id DESC LIMIT ?)`,
        )
        .run(KEPT_AUTOMATIC_POINTS);
    });
  }

  listRestorePoints(): readonly RestorePoint[] {
    return this.#database
      .prepare('SELECT id, name, at, automatic FROM restore_points ORDER BY id DESC')
      .all()
      .map((row) => {
        const point = PointRow.parse(row);
        return { ...point, automatic: Boolean(point.automatic) };
      });
  }

  readRestorePoint(id: number): GameState {
    const row = this.#database.prepare('SELECT state FROM restore_points WHERE id = ?').get(id);
    return mend(GameStateSchema.parse(JSON.parse(StateRow.parse(row).state)));
  }

  /** Folds the journal into the snapshot, which also refreshes the summary. */
  finish(state: GameState): void {
    this.#writeSnapshot(state);
    this.close();
  }

  close(): void {
    this.#database.close();
  }

  #attempt(read: () => GameState | undefined): GameState | undefined {
    try {
      return read();
    } catch (error) {
      console.error('Part of the campaign is unreadable', error);
      return undefined;
    }
  }

  #readLatest(): GameState {
    const { state, revision, pending } = readLatest(this.#database);
    this.#revision = revision;
    this.#pending = pending;
    return state;
  }

  #readNewestPoint(): GameState | undefined {
    const [newest] = this.listRestorePoints();
    return newest && this.readRestorePoint(newest.id);
  }

  #writeMeta(key: string, value: string): void {
    this.#database
      .prepare(
        'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      )
      .run(key, value);
  }

  #writeSnapshot(state: GameState): void {
    this.#transaction(() => {
      this.#database
        .prepare(
          `INSERT INTO snapshot (id, revision, state) VALUES (1, ?, ?)
           ON CONFLICT (id) DO UPDATE SET revision = excluded.revision, state = excluded.state`,
        )
        .run(this.#revision, JSON.stringify(state));
      this.#database.exec('DELETE FROM changes');
      this.#writeMeta('summary', JSON.stringify(summaryOf(state, Date.now())));
    });
    this.#pending = 0;
  }

  #transaction(work: () => void): void {
    this.#database.exec('BEGIN IMMEDIATE');
    try {
      work();
      this.#database.exec('COMMIT');
    } catch (error) {
      this.#database.exec('ROLLBACK');
      throw error;
    }
  }
}
