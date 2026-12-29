export interface History<T> {
  readonly present: T;
  readonly past: readonly T[];
  /** Names the last change, so that typing into one field becomes one step back, not twenty. */
  readonly tag: string | undefined;
}

const MAX_STEPS = 200;

export const startHistory = <T>(present: T): History<T> => ({
  present,
  past: [],
  tag: undefined,
});

export function commit<T>(history: History<T>, present: T, tag?: string): History<T> {
  if (present === history.present) return history;
  const continues = tag !== undefined && tag === history.tag;
  const past = continues ? history.past : [...history.past, history.present].slice(-MAX_STEPS);
  return { present, past, tag };
}

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return { present: previous, past: history.past.slice(0, -1), tag: undefined };
}
