import type { ReactElement } from 'react';
import { LANGUAGES, LANGUAGE_NAMES, type Language } from '@shared/locale';
import type { Translate } from '../App';
import logo from '../assets/logo.svg';
import { UpdateCheck, UpdateNotice } from './UpdateNotice';
import { useUpdates } from './use-updates';

interface StartScreenProps {
  readonly t: Translate;
  readonly version: string;
  readonly language: Language;
  readonly saveFailed: boolean;
  readonly onPlay: () => void;
  readonly onJoin: () => void;
  readonly onOpenCreatures: () => void;
  readonly onLanguageChange: (language: Language) => void;
  readonly onOpenSettings: () => void;
}

export function StartScreen({
  t,
  version,
  language,
  saveFailed,
  onPlay,
  onJoin,
  onOpenCreatures,
  onLanguageChange,
  onOpenSettings,
}: StartScreenProps): ReactElement {
  const { update, wasAsked, check } = useUpdates();
  const actions = [
    { name: 'create', onClick: onPlay },
    { name: 'join', onClick: onJoin },
    { name: 'creatures', onClick: onOpenCreatures },
  ] as const;
  return (
    <main className="start">
      <header className="start-header">
        <img src={logo} alt="" />
        <div>
          <h1>MapTool Lite</h1>
          <p>{t('app.tagline')}</p>
        </div>
      </header>

      <UpdateNotice t={t} update={update} />

      <nav className="start-actions">
        {actions.map(({ name, onClick }) => (
          <button key={name} type="button" className="start-action" onClick={onClick}>
            <span className="start-action-title">{t(`start.${name}.title`)}</span>
            <span className="start-action-hint">{t(`start.${name}.hint`)}</span>
          </button>
        ))}
      </nav>

      <footer className="start-footer">
        <fieldset className="language">
          <legend>{t('settings.language')}</legend>
          {LANGUAGES.map((option) => (
            <label key={option}>
              <input
                type="radio"
                name="language"
                checked={option === language}
                onChange={() => {
                  onLanguageChange(option);
                }}
              />
              <span lang={option}>{LANGUAGE_NAMES[option]}</span>
            </label>
          ))}
        </fieldset>
        <button type="button" onClick={onOpenSettings}>
          {t('settings.title')}
        </button>
        <UpdateCheck t={t} update={update} wasAsked={wasAsked} onCheck={check} />
        <span className="version">{t('app.version', { version })}</span>
        {saveFailed && <p role="alert">{t('settings.saveFailed')}</p>}
      </footer>
    </main>
  );
}
