const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const GOLDEN_STEP = 0x6d2b79f5;
const UINT32 = 2 ** 32;

/** FNV-1a. */
const hash = (text: string): number =>
  Array.from(text).reduce(
    (sum, letter) => Math.imul(sum ^ (letter.codePointAt(0) ?? 0), FNV_PRIME),
    FNV_OFFSET,
  );

/** Mulberry32: every client draws the same numbers from the same text. Returns values from 0 up to 1. */
export function seededRandom(seed: string): () => number {
  let state = hash(seed);
  return () => {
    state = (state + GOLDEN_STEP) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32;
  };
}
