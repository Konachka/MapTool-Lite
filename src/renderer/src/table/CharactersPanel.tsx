import { useState, type ReactElement } from 'react';
import { assetUrl } from '@shared/assets';
import type { User } from '@shared/game/apply-command';
import type { Character, GameState, Scene } from '@shared/game/state';
import { EMPTY_SHEET } from '@shared/rules/character';
import {
  importLssJson,
  SheetImportError,
  type ImportedSheet,
  type ImportNote,
} from '@shared/rules/import-lss';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { ConfirmButton, pickFile, TrashIcon } from '../ui';

interface CharactersPanelProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly state: GameState;
  readonly user: User;
  readonly scene: Scene | undefined;
  readonly onOpen: (id: string) => void;
  readonly onPlace: (character: Character) => void;
}

const PDF_SUFFIX = '.pdf';

async function readSheet(file: File): Promise<ImportedSheet> {
  if (!file.name.toLowerCase().endsWith(PDF_SUFFIX)) return importLssJson(await file.text());
  // Loaded on demand: the PDF reader is larger than the rest of the window together.
  const [{ readPdfPages }, { importLssPdf }] = await Promise.all([
    import('../pdf/read-pdf'),
    import('@shared/rules/import-lss-pdf'),
  ]);
  return importLssPdf(await readPdfPages(await file.arrayBuffer()));
}

async function savePortrait(url: string): Promise<string | null> {
  try {
    const data = await window.maptool.fetchPortrait(url);
    return data ? await window.maptool.saveImage(data) : null;
  } catch (error) {
    // The character is worth importing without a portrait too.
    console.warn('The portrait was not saved', error);
    return null;
  }
}

export function CharactersPanel({
  t,
  client,
  state,
  user,
  scene,
  onOpen,
  onPlace,
}: CharactersPanelProps): ReactElement {
  const [notes, setNotes] = useState<readonly ImportNote[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const isMaster = user.role === 'master';
  const ownerId = isMaster ? null : user.id;
  const characters = Object.values(state.characters).sort((a, b) =>
    a.sheet.name.localeCompare(b.sheet.name),
  );

  const create = (sheet: Character['sheet'], portraitId: string | null): void => {
    const id = crypto.randomUUID();
    client.run({ type: 'character.create', character: { id, ownerId, portraitId, sheet } });
    onOpen(id);
  };
  const importSheet = async (file: File): Promise<void> => {
    setBusy(true);
    setFailed(false);
    setNotes([]);
    try {
      const imported = await readSheet(file);
      const { portraitUrl } = imported;
      create(imported.sheet, portraitUrl ? await savePortrait(portraitUrl) : null);
      setNotes(imported.notes);
    } catch (error) {
      if (!(error instanceof SheetImportError)) console.error('Importing a sheet failed', error);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel-section">
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => {
          pickFile('.json,.pdf', (file) => void importSheet(file));
        }}
      >
        {t(busy ? 'characters.importing' : 'characters.import')}
      </button>
      <p className="hint">{t('characters.importHint')}</p>
      <button
        type="button"
        onClick={() => {
          create({ ...EMPTY_SHEET, name: t('characters.newName') }, null);
        }}
      >
        {t('characters.create')}
      </button>
      {failed && <p role="alert">{t('characters.importFailed')}</p>}
      {notes.map((note) => (
        <p key={note} role="status" className="notice">
          {t(`importNote.${note}`)}
        </p>
      ))}
      {!characters.length && <p className="hint">{t('characters.none')}</p>}
      <ul className="item-list">
        {characters.map((character) => {
          const { id, sheet, portraitId } = character;
          return (
            <li key={id} className="character">
              <button
                type="button"
                className="item"
                onClick={() => {
                  onOpen(id);
                }}
              >
                {portraitId ? (
                  <img src={assetUrl({ kind: 'image', imageId: portraitId })} alt="" />
                ) : (
                  <span className="item-blank">{Array.from(sheet.name)[0] ?? '?'}</span>
                )}
                <span className="item-name">{sheet.name || t('tokens.unnamed')}</span>
                <span className="hint">{sheet.info.class}</span>
              </button>
              {isMaster && (
                <div className="row character-actions">
                  <select
                    className="grow"
                    value={character.ownerId ?? ''}
                    aria-label={t('token.owner')}
                    onChange={(event) => {
                      client.run({
                        type: 'character.assign',
                        id,
                        ownerId: event.target.value || null,
                      });
                    }}
                  >
                    <option value="">{t('token.noOwner')}</option>
                    {Object.values(state.players).map((player) => (
                      <option key={player.id} value={player.id}>
                        {player.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!scene}
                    onClick={() => {
                      onPlace(character);
                    }}
                  >
                    {t('characters.place')}
                  </button>
                  <ConfirmButton
                    t={t}
                    className="quiet"
                    label={t('characters.delete', { name: sheet.name })}
                    question={t('characters.deleteQuestion', { name: sheet.name })}
                    onConfirm={() => {
                      client.run({ type: 'character.delete', id });
                    }}
                  >
                    <TrashIcon />
                  </ConfirmButton>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
