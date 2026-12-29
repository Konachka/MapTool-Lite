import { randomBytes, randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { FileErrorCode, hasErrorCode } from './errors';
import { writeJsonFile } from './json-file';

const IdentitySchema = z.object({
  /** Proves to a Master that this is the same player as last time. Never shown anywhere. */
  playerKey: z.string().min(32),
  /** Stays the same between games so that players need not type a new one each evening. */
  roomCode: z.string().length(6),
});
export type Identity = Readonly<z.infer<typeof IdentitySchema>>;

const KEY_BYTES = 32;
const CODE_RANGE = { min: 100_000, max: 1_000_000 } as const;

export async function loadIdentity(path: string): Promise<Identity> {
  try {
    return IdentitySchema.parse(JSON.parse(await readFile(path, 'utf8')));
  } catch (error) {
    if (!hasErrorCode(error, FileErrorCode.Missing)) {
      console.warn('The identity file is unreadable, a new one is made', error);
    }
    const identity: Identity = {
      playerKey: randomBytes(KEY_BYTES).toString('hex'),
      roomCode: String(randomInt(CODE_RANGE.min, CODE_RANGE.max)),
    };
    writeJsonFile(path, identity);
    return identity;
  }
}
