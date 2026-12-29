import { ImportRequestSchema, type ImportMessage } from './import-messages';
import { importMap, MapImportError } from './map-import';

/** Runs in its own process: cancelling is killing it, and a decoder crash cannot end the game. */
const send = (message: ImportMessage): void => {
  process.parentPort.postMessage(message);
};

async function run(raw: unknown): Promise<void> {
  try {
    const { source, library } = ImportRequestSchema.parse(raw);
    const map = await importMap(source, library, (fraction) => {
      send({ type: 'progress', fraction });
    });
    send({ type: 'done', map });
  } catch (error) {
    console.error(error);
    send({ type: 'failed', reason: error instanceof MapImportError ? error.reason : 'unknown' });
  }
}

process.parentPort.once('message', (event) => void run(event.data));
