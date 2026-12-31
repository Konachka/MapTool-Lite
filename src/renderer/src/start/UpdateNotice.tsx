import type { ReactElement } from 'react';
import type { UpdateStatus } from '@shared/updates';
import type { Translate } from '../App';
import './updates.css';

const PERCENT = 100;

/** The way to a new version, one step at a time. Nothing when there is none. */
export function UpdateNotice({
  t,
  update,
}: {
  readonly t: Translate;
  readonly update: UpdateStatus;
}): ReactElement | null {
  if (update.status === 'available') {
    const { version } = update;
    return (
      <section className="update" role="status">
        <div>
          <strong>{t('updates.available', { version })}</strong>
          <p className="hint">{t('updates.availableHint')}</p>
        </div>
        <button
          type="button"
          className="primary"
          onClick={() => void window.maptool.downloadUpdate()}
        >
          {t('updates.download')}
        </button>
      </section>
    );
  }
  if (update.status === 'downloading') {
    const { version, fraction } = update;
    const percent = String(Math.round(fraction * PERCENT));
    return (
      <section className="update">
        <label className="update-progress">
          <strong>{t('updates.downloading', { version, percent })}</strong>
          <progress value={fraction} />
        </label>
      </section>
    );
  }
  if (update.status === 'ready') {
    const { version } = update;
    return (
      <section className="update" role="status">
        <div>
          <strong>{t('updates.ready', { version })}</strong>
          <p className="hint">{t('updates.readyHint')}</p>
        </div>
        <button
          type="button"
          className="primary"
          onClick={() => void window.maptool.installUpdate()}
        >
          {t('updates.install')}
        </button>
      </section>
    );
  }
  return null;
}

/** Beside the number of the version: asks for a new one and tells what came of it. */
export function UpdateCheck({
  t,
  update,
  wasAsked,
  onCheck,
}: {
  readonly t: Translate;
  readonly update: UpdateStatus;
  readonly wasAsked: boolean;
  readonly onCheck: () => void;
}): ReactElement | null {
  if (['available', 'downloading', 'ready'].includes(update.status)) return null;
  const isDownloadLost = update.status === 'failed' && update.during === 'download';
  // The check at the start is nobody's concern unless it finds something.
  const answer = wasAsked || isDownloadLost ? answerOf(update) : undefined;
  return (
    <>
      <button type="button" disabled={update.status === 'checking'} onClick={onCheck}>
        {t('updates.check')}
      </button>
      {answer && (
        <span className="update-answer" role="status">
          {t(answer)}
        </span>
      )}
    </>
  );
}

const answerOf = (update: UpdateStatus): Parameters<Translate>[0] | undefined => {
  if (update.status === 'failed') return `updates.failed.${update.during}`;
  const texts: Partial<Record<UpdateStatus['status'], Parameters<Translate>[0]>> = {
    checking: 'updates.checking',
    latest: 'updates.latest',
    unsupported: 'updates.unsupported',
  };
  return texts[update.status];
};
