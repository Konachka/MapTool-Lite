import { useCallback, useEffect, useRef, useState } from 'react';

const SEND_DELAY_MS = 500;

export interface Draft {
  readonly text: string;
  readonly edit: (text: string) => void;
  /** Sends what is still waiting and goes back to showing the stored value. */
  readonly finish: () => void;
}

/**
 * Keeps what is being typed apart from the stored value, so that changes arriving from elsewhere
 * do not overwrite it. Reports after a pause, on `finish` and when the field disappears.
 */
export function useDraft(value: string, onCommit: (text: string) => void): Draft {
  const [draft, setDraft] = useState<string>();
  const waiting = useRef<string>(undefined);
  const timer = useRef<number>(undefined);
  const commit = useRef(onCommit);

  useEffect(() => {
    commit.current = onCommit;
  });

  const send = useCallback((): void => {
    window.clearTimeout(timer.current);
    const text = waiting.current;
    waiting.current = undefined;
    if (text !== undefined) commit.current(text);
  }, []);

  useEffect(() => send, [send]);

  return {
    text: draft ?? value,
    edit: (text) => {
      setDraft(text);
      waiting.current = text;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(send, SEND_DELAY_MS);
    },
    finish: () => {
      send();
      setDraft(undefined);
    },
  };
}
