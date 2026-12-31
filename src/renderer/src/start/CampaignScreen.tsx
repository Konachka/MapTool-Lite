import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { assetUrl } from '@shared/assets';
import type { CampaignListItem, TransferFailure } from '@shared/campaigns';
import type { Language, MessageKey } from '@shared/locale';
import type { Translate } from '../App';
import { GameClient } from '../game/game-client';
import { ConfirmButton, TrashIcon } from '../ui';

interface CampaignScreenProps {
  readonly t: Translate;
  readonly language: Language;
  readonly onBack: () => void;
  readonly onOpened: (client: GameClient, recovered: boolean) => void;
}

type ImportState =
  | { readonly status: 'idle' }
  | { readonly status: 'running'; readonly fraction: number }
  | { readonly status: 'failed'; readonly reason: TransferFailure };

const PERCENT = 100;

/** The Master's shelf: start a new campaign or go on with an old one. */
export function CampaignScreen({
  t,
  language,
  onBack,
  onOpened,
}: CampaignScreenProps): ReactElement {
  const [campaigns, setCampaigns] = useState<readonly CampaignListItem[]>();
  const [name, setName] = useState('');
  const [error, setError] = useState<MessageKey>();
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState<ImportState>({ status: 'idle' });

  const reload = useCallback(async (): Promise<void> => {
    try {
      setCampaigns(await window.maptool.listCampaigns());
    } catch (cause) {
      console.error('Listing campaigns failed', cause);
      setError('campaigns.listFailed');
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after a request
    void reload();
    return window.maptool.onTransferProgress((fraction) => {
      // The last report may come after the answer, which must stay.
      setImporting((current) =>
        current.status === 'running' ? { ...current, fraction } : current,
      );
    });
  }, [reload]);

  const open = async (id: string): Promise<void> => {
    setBusy(true);
    setError(undefined);
    // Listens before the game starts, because its state is sent as soon as it does.
    const client = new GameClient();
    try {
      const result = await window.maptool.openCampaign(id);
      if (result.status === 'opened') {
        onOpened(client, result.recovered);
        return;
      }
      setError(`campaigns.problem.${result.reason}`);
    } catch (cause) {
      console.error('Opening the campaign failed', cause);
      setError('campaigns.problem.damaged');
    }
    client.dispose();
    setBusy(false);
  };
  const create = async (): Promise<void> => {
    try {
      await open(await window.maptool.createCampaign(name.trim()));
    } catch (cause) {
      console.error('Creating the campaign failed', cause);
      setError('campaigns.createFailed');
    }
  };
  const remove = async (id: string): Promise<void> => {
    try {
      await window.maptool.deleteCampaign(id);
      await reload();
    } catch (cause) {
      console.error('Deleting the campaign failed', cause);
      setError('campaigns.deleteFailed');
    }
  };
  const importArchive = async (): Promise<void> => {
    setImporting({ status: 'running', fraction: 0 });
    const result = await window.maptool.importCampaign();
    setImporting(
      result.status === 'failed' ? { status: 'failed', reason: result.reason } : { status: 'idle' },
    );
    await reload();
  };

  const isImporting = importing.status === 'running';
  return (
    <main className="start">
      <div className="start-bar">
        <button type="button" onClick={onBack}>
          {t('common.back')}
        </button>
        <h1>{t('campaigns.title')}</h1>
      </div>
      <form
        className="row"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) void create();
        }}
      >
        <input
          className="grow"
          value={name}
          maxLength={100}
          placeholder={t('campaigns.newName')}
          aria-label={t('campaigns.newName')}
          autoFocus
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        <button type="submit" className="primary" disabled={!name.trim() || busy}>
          {t('campaigns.create')}
        </button>
      </form>
      {error && <p role="alert">{t(error)}</p>}
      <ul className="campaigns">
        {campaigns?.map((campaign) => (
          <li key={campaign.id}>
            <button
              type="button"
              className="campaign"
              disabled={busy || campaign.problem !== undefined}
              onClick={() => void open(campaign.id)}
            >
              {campaign.mapId ? (
                <img src={assetUrl({ kind: 'thumbnail', mapId: campaign.mapId })} alt="" />
              ) : (
                <span className="campaign-blank" />
              )}
              <span className="campaign-name">{campaign.name || t('campaigns.unnamed')}</span>
              <span className="hint">
                {campaign.problem
                  ? t(`campaigns.problem.${campaign.problem}`)
                  : new Date(campaign.updatedAt).toLocaleString(language)}
              </span>
            </button>
            <ConfirmButton
              t={t}
              className="quiet"
              label={t('campaigns.delete', { name: campaign.name })}
              question={t('campaigns.deleteQuestion', { name: campaign.name })}
              onConfirm={() => void remove(campaign.id)}
            >
              <TrashIcon />
            </ConfirmButton>
          </li>
        ))}
      </ul>
      {campaigns?.length === 0 && <p className="hint">{t('campaigns.empty')}</p>}
      <div className="row">
        <button type="button" disabled={isImporting} onClick={() => void importArchive()}>
          {t('campaigns.import')}
        </button>
        {isImporting && (
          <>
            <progress className="grow" value={importing.fraction} max={1} />
            <span>{Math.round(importing.fraction * PERCENT)}%</span>
            <button type="button" onClick={() => void window.maptool.cancelTransfer()}>
              {t('common.cancel')}
            </button>
          </>
        )}
      </div>
      {importing.status === 'failed' && <p role="alert">{t(`transfer.${importing.reason}`)}</p>}
    </main>
  );
}
