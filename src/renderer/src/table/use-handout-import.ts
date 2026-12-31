import { useState } from 'react';
import { MAX_IMAGE_BYTES, type ImageFailure, type ImageResult } from '@shared/images';
import type { GameClient } from '../game/game-client';
import { nameOfFile } from '../ui';

export interface HandoutFailure {
  readonly id: string;
  readonly fileName: string;
  readonly reason: ImageFailure;
}

export interface HandoutImport {
  readonly isRunning: boolean;
  readonly failures: readonly HandoutFailure[];
  readonly add: (files: readonly File[]) => Promise<void>;
  readonly dismissFailures: () => void;
}

async function store(file: File): Promise<ImageResult> {
  // Before reading: somebody may drop a film.
  if (file.size > MAX_IMAGE_BYTES) return { status: 'failed', reason: 'tooLarge' };
  try {
    return await window.maptool.saveHandoutImage(await file.arrayBuffer());
  } catch (error) {
    console.error('A picture to show was not stored', error);
    return { status: 'failed', reason: 'unknown' };
  }
}

/** Belongs to the table rather than to the panel, which goes away with its tab. */
export function useHandoutImport(client: GameClient): HandoutImport {
  const [batches, setBatches] = useState(0);
  const [failures, setFailures] = useState<readonly HandoutFailure[]>([]);
  const isRunning = batches > 0;

  const add = async (files: readonly File[]): Promise<void> => {
    if (!files.length) return;
    if (!isRunning) setFailures([]);
    setBatches((count) => count + 1);
    // One after another: several large pictures at once would take a lot of memory.
    for (const file of files) {
      const result = await store(file);
      const id = crypto.randomUUID();
      if (result.status === 'stored') {
        const handout = { id, name: nameOfFile(file), imageId: result.imageId };
        client.run({ type: 'handout.add', handout });
      } else {
        const failure = { id, fileName: file.name, reason: result.reason };
        setFailures((current) => [...current, failure]);
      }
    }
    setBatches((count) => count - 1);
  };
  const dismissFailures = (): void => {
    setFailures([]);
  };
  return { isRunning, failures, add, dismissFailures };
}
