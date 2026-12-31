import { useEffect, useState, type ReactElement } from 'react';
import type { RestorePoint, TransferResult } from '@shared/campaigns';
import type { Language } from '@shared/locale';
import type { Translate } from '../App';
import { ConfirmButton, Modal } from '../ui';

interface SavesDialogProps {
  readonly t: Translate;
  readonly language: Language;
  readonly onClose: () => void;
}

type ExportState = TransferResult | { readonly status: 'running'; readonly fraction: number };

export function SavesDialog({ t, language, onClose }: SavesDialogProps): ReactElement {
  const [points, setPoints] = useState<readonly RestorePoint[]>([]);
  const [name, setName] = useState('');
  const [exporting, setExporting] = useState<ExportState>();

  const reload = async (): Promise<void> => {
    setPoints(await window.maptool.listRestorePoints());
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after a request
    void reload();
    return window.maptool.onTransferProgress((fraction) => {
      // The last report may come after the answer, which must stay.
      setExporting((current) =>
        current?.status === 'running' ? { ...current, fraction } : current,
      );
    });
  }, []);

  const add = async (): Promise<void> => {
    await window.maptool.addRestorePoint(name.trim());
    setName('');
    await reload();
  };
  const goBack = async (id: number): Promise<void> => {
    await window.maptool.openRestorePoint(id);
    onClose();
  };
  const exportCampaign = async (): Promise<void> => {
    setExporting({ status: 'running', fraction: 0 });
    setExporting(await window.maptool.exportCampaign());
  };

  return (
    <Modal title={t('saves.title')} closeLabel={t('common.done')} onClose={onClose}>
      <p className="hint">{t('saves.auto')}</p>
      <form
        className="row"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) void add();
        }}
      >
        <input
          className="grow"
          value={name}
          maxLength={100}
          placeholder={t('saves.name')}
          aria-label={t('saves.name')}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        <button type="submit" className="primary" disabled={!name.trim()}>
          {t('saves.add')}
        </button>
      </form>
      <ul className="saves">
        {points.map((point) => (
          <li key={point.id} className="row">
            <span className="grow">
              {point.automatic ? t('saves.automatic') : point.name}{' '}
              <span className="hint">{new Date(point.at).toLocaleString(language)}</span>
            </span>
            <ConfirmButton
              t={t}
              label={t('saves.open')}
              question={t('saves.openQuestion')}
              confirmLabel={t('saves.open')}
              onConfirm={() => void goBack(point.id)}
            />
          </li>
        ))}
      </ul>
      <h3>{t('saves.archive')}</h3>
      <p className="hint">{t('saves.archiveHint')}</p>
      <div className="row">
        <button
          type="button"
          disabled={exporting?.status === 'running'}
          onClick={() => void exportCampaign()}
        >
          {t('saves.export')}
        </button>
        {exporting?.status === 'running' && (
          <>
            <progress className="grow" value={exporting.fraction} max={1} />
            <button type="button" onClick={() => void window.maptool.cancelTransfer()}>
              {t('common.cancel')}
            </button>
          </>
        )}
        {exporting?.status === 'done' && <span role="status">{t('saves.exported')}</span>}
      </div>
      {exporting?.status === 'failed' && <p role="alert">{t(`transfer.${exporting.reason}`)}</p>}
    </Modal>
  );
}
