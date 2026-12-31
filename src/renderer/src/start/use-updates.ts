import { useCallback, useEffect, useState } from 'react';
import type { UpdateStatus } from '@shared/updates';

interface Updates {
  readonly update: UpdateStatus;
  /** Whether the user has asked, and so wants to hear that there is nothing new. */
  readonly wasAsked: boolean;
  readonly check: () => void;
}

/** Follows the updater of the application and asks it once by itself. */
export function useUpdates(): Updates {
  const [update, setUpdate] = useState<UpdateStatus>({ status: 'idle' });
  const [wasAsked, setWasAsked] = useState(false);

  useEffect(() => {
    let isGone = false;
    const unsubscribe = window.maptool.onUpdateStatus(setUpdate);
    const start = async (): Promise<void> => {
      const known = await window.maptool.getUpdateStatus();
      if (isGone) return;
      setUpdate(known);
      if (known.status === 'idle') await window.maptool.checkForUpdate();
    };
    void start();
    return () => {
      isGone = true;
      unsubscribe();
    };
  }, []);

  const check = useCallback((): void => {
    setWasAsked(true);
    void window.maptool.checkForUpdate();
  }, []);
  return { update, wasAsked, check };
}
