import { ipcMain } from 'electron';
import { z } from 'zod';
import { CreatureSchema, IdSchema, type Creature } from '@shared/game/state';
import { IpcChannel } from '@shared/ipc';
import type { CreatureLibrary } from './creature-library';
import { saveImage } from './image-store';

const ImageDataSchema = z.instanceof(ArrayBuffer);

/** Works without a running game: the library is also open in the main menu. */
export function registerCreatureIpc(library: CreatureLibrary, imagesDirectory: string): void {
  ipcMain.handle(IpcChannel.ListCreatures, (): readonly Creature[] => library.list());
  ipcMain.handle(IpcChannel.SaveCreature, (_event, raw: unknown): readonly Creature[] =>
    library.save(CreatureSchema.parse(raw)),
  );
  ipcMain.handle(IpcChannel.DeleteCreature, (_event, raw: unknown): readonly Creature[] =>
    library.delete(IdSchema.parse(raw)),
  );
  ipcMain.handle(IpcChannel.SaveCreatureImage, (_event, raw: unknown): Promise<string> =>
    saveImage(imagesDirectory, new Uint8Array(ImageDataSchema.parse(raw))),
  );
}
