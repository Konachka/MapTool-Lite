import { copyFileSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import { CreatureSchema, type Creature } from '@shared/game/state';
import { FileErrorCode, hasErrorCode } from './errors';
import { writeJsonFile } from './json-file';
import { databasePath } from './session/campaign-library';
import { readCampaignState, readCampaignSummary } from './session/campaign-store';
import { referencesIn } from './session/unused-assets';

export class CreatureLibraryError extends Error {
  override readonly name = 'CreatureLibraryError';

  constructor(
    readonly reason: 'newerVersion' | 'damaged',
    options?: ErrorOptions,
  ) {
    super(`The library of creatures cannot be used: ${reason}`, options);
  }
}

const LIBRARY_VERSION = 1;
const VersionSchema = z.object({ version: z.int().positive() });
/** The creatures are checked one by one, so that a bad one does not take the others with it. */
const LibrarySchema = z.object({ creatures: z.array(z.unknown()) });

type Shelf = ReadonlyMap<string, Creature>;

const shelve = (creatures: readonly Creature[]): Shelf =>
  new Map(creatures.map((creature) => [creature.id, creature]));

function readIfPresent(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (hasErrorCode(error, FileErrorCode.Missing)) return undefined;
    throw error;
  }
}

function decode(text: string): { readonly shelf: Shelf; readonly isWhole: boolean } {
  try {
    const content: unknown = JSON.parse(text);
    // Before the rest: a newer format may keep its creatures in some other way.
    if (VersionSchema.parse(content).version > LIBRARY_VERSION) {
      throw new CreatureLibraryError('newerVersion');
    }
    const { creatures } = LibrarySchema.parse(content);
    const valid = creatures.flatMap((raw) => {
      const { data } = CreatureSchema.safeParse(raw);
      return data ? [data] : [];
    });
    return { shelf: shelve(valid), isWhole: valid.length === creatures.length };
  } catch (error) {
    if (error instanceof CreatureLibraryError) throw error;
    throw new CreatureLibraryError('damaged', { cause: error });
  }
}

/** Up to version 0.13 every campaign had a library of its own. */
function creaturesOfCampaigns(directory: string): readonly Creature[] {
  return (
    readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap(({ name }) => {
        try {
          const path = databasePath(directory, name);
          const { updatedAt } = readCampaignSummary(path);
          return [{ updatedAt, creatures: Object.values(readCampaignState(path).creatures) }];
        } catch (error) {
          console.warn(`The creatures of campaign ${name} were not collected`, error);
          return [];
        }
      })
      // The same creature may be in several; the last one wins, and it is the latest played.
      .sort((a, b) => a.updatedAt - b.updatedAt)
      .flatMap(({ creatures }) => creatures)
  );
}

/**
 * The Master's creatures, one library for all campaigns. The file is read anew every time, so two
 * copies of the application that share a folder do not undo each other's work.
 */
export class CreatureLibrary {
  readonly #file: string;
  readonly #campaigns: string;

  constructor(paths: { readonly creatures: string; readonly campaigns: string }) {
    this.#file = paths.creatures;
    this.#campaigns = paths.campaigns;
  }

  list(): readonly Creature[] {
    return [...this.#read().values()];
  }

  save(creature: Creature): readonly Creature[] {
    return this.#write(new Map([...this.#read(), [creature.id, creature]]));
  }

  delete(id: string): readonly Creature[] {
    return this.#write(new Map([...this.#read()].filter(([known]) => known !== id)));
  }

  /** Creatures that are already here stay as they are. */
  addUnknown(creatures: readonly Creature[]): void {
    const present = this.#read();
    const unknown = creatures.filter(({ id }) => !present.has(id));
    if (unknown.length) this.#write(new Map([...present, ...shelve(unknown)]));
  }

  /**
   * Every picture the library needs, damaged copies set aside earlier included: they may yet be
   * mended by hand. Throws when the library is unreadable, because then nobody knows.
   */
  referencedImages(): readonly string[] {
    const text = readIfPresent(this.#file);
    if (text !== undefined) decode(text);
    const directory = dirname(this.#file);
    const setAside = readdirSync(directory)
      .filter((name) => name.startsWith(this.#damagedPrefix))
      .map((name) => readFileSync(join(directory, name), 'utf8'));
    return [text ?? '', ...setAside].flatMap(referencesIn);
  }

  get #damagedPrefix(): string {
    return `${basename(this.#file, '.json')}.damaged-`;
  }

  #damagedPath(): string {
    // Windows does not allow colons in file names.
    const date = new Date().toISOString().replaceAll(':', '-');
    return join(dirname(this.#file), `${this.#damagedPrefix}${date}.json`);
  }

  #read(): Shelf {
    const text = readIfPresent(this.#file);
    if (text === undefined) return this.#collect();
    try {
      const { shelf, isWhole } = decode(text);
      if (!isWhole) {
        console.warn('Some creatures of the library are damaged; the old file is kept beside it');
        copyFileSync(this.#file, this.#damagedPath());
        this.#write(shelf);
      }
      return shelf;
    } catch (error) {
      if (!(error instanceof CreatureLibraryError) || error.reason !== 'damaged') throw error;
      console.warn('The library of creatures is damaged and starts anew', error);
      renameSync(this.#file, this.#damagedPath());
      return this.#collect();
    }
  }

  /** Happens once: later the campaigns would bring back what was deleted from the library. */
  #collect(): Shelf {
    const shelf = shelve(creaturesOfCampaigns(this.#campaigns));
    this.#write(shelf);
    return shelf;
  }

  #write(shelf: Shelf): readonly Creature[] {
    const creatures = [...shelf.values()];
    writeJsonFile(this.#file, { version: LIBRARY_VERSION, creatures });
    return creatures;
  }
}
