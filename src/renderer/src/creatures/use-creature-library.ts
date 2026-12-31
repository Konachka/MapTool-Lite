import { useEffect, useState } from 'react';
import type { Creature } from '@shared/game/state';
import type { MessageKey } from '@shared/locale';

interface CreatureShelf {
  /** Undefined until the library has been read. */
  readonly creatures: readonly Creature[] | undefined;
  readonly problem: MessageKey | undefined;
  readonly busy: boolean;
  /** Both return false when nothing was written. */
  readonly save: (creature: Creature) => Promise<boolean>;
  readonly remove: (id: string) => Promise<boolean>;
  /** Returns the id of the stored picture. */
  readonly saveImage: (image: Blob) => Promise<string | undefined>;
}

/** The library kept on this computer, the same for all campaigns. */
export function useCreatureLibrary(): CreatureShelf {
  const [creatures, setCreatures] = useState<readonly Creature[]>();
  const [problem, setProblem] = useState<MessageKey>();
  const [busy, setBusy] = useState(false);

  const attempt = async <TResult>(
    work: () => Promise<TResult>,
    failure: MessageKey,
  ): Promise<TResult | undefined> => {
    setBusy(true);
    setProblem(undefined);
    try {
      return await work();
    } catch (error) {
      console.error('The library of creatures did not do what was asked', error);
      setProblem(failure);
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  const change = async (
    work: () => Promise<readonly Creature[]>,
    failure: MessageKey,
  ): Promise<boolean> => {
    const updated = await attempt(work, failure);
    if (updated) setCreatures(updated);
    return updated !== undefined;
  };

  useEffect(() => {
    let isOpen = true;
    const load = async (): Promise<void> => {
      try {
        const found = await window.maptool.listCreatures();
        if (isOpen) setCreatures(found);
      } catch (error) {
        console.error('The library of creatures was not read', error);
        if (isOpen) setProblem('creatures.readFailed');
      }
    };
    void load();
    return () => {
      isOpen = false;
    };
  }, []);

  return {
    creatures,
    problem,
    busy,
    save: (creature) => change(() => window.maptool.saveCreature(creature), 'creatures.saveFailed'),
    remove: (id) => change(() => window.maptool.deleteCreature(id), 'creatures.deleteFailed'),
    saveImage: (image) =>
      attempt(
        async () => window.maptool.saveCreatureImage(await image.arrayBuffer()),
        'image.failed',
      ),
  };
}
