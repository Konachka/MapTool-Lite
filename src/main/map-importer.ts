import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { utilityProcess, type UtilityProcess } from 'electron';
import type { ImportResult } from '@shared/maps';
import { ImportMessageSchema, type ImportRequest } from './import-messages';
import { removePartialImports } from './map-library';

export interface MapImporter {
  readonly run: (source: string, onProgress: (fraction: number) => void) => Promise<ImportResult>;
  readonly cancel: () => void;
}

const WORKER_FILE = 'import-worker.js';

/** One import at a time: cutting two huge images at once would fight for the same disk and cores. */
export function createMapImporter(library: string): MapImporter {
  let busy = false;
  let worker: UtilityProcess | undefined;

  const runWorker = (
    request: ImportRequest,
    onProgress: (fraction: number) => void,
  ): Promise<ImportResult> =>
    new Promise((resolve) => {
      let result: ImportResult | undefined;
      const child = utilityProcess.fork(join(import.meta.dirname, WORKER_FILE), [], {
        serviceName: 'MapTool Lite map import',
      });
      worker = child;
      child.on('message', (raw: unknown) => {
        const message = ImportMessageSchema.parse(raw);
        if (message.type === 'progress') {
          onProgress(message.fraction);
          return;
        }
        result =
          message.type === 'done'
            ? { status: 'imported', map: message.map }
            : { status: 'failed', reason: message.reason };
        child.kill();
      });
      child.once('exit', () => {
        // cancel() clears `worker` first, which tells a requested stop from a crash.
        const crashed = worker === child;
        worker = undefined;
        resolve(
          result ?? (crashed ? { status: 'failed', reason: 'unknown' } : { status: 'cancelled' }),
        );
      });
      child.postMessage(request);
    });

  return {
    run: async (source, onProgress) => {
      if (busy) return { status: 'failed', reason: 'busy' };
      busy = true;
      try {
        await mkdir(library, { recursive: true });
        const result = await runWorker({ source, library }, onProgress);
        if (result.status !== 'imported') await removePartialImports(library);
        return result;
      } finally {
        busy = false;
      }
    },
    cancel: () => {
      const child = worker;
      worker = undefined;
      child?.kill();
    },
  };
}
