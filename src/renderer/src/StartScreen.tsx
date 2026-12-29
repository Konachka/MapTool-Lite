import type { ReactElement } from 'react';
import { LANGUAGES, LANGUAGE_NAMES, type Language } from '@shared/i18n';
import type { Translate } from './App';

const START_ACTIONS = ['create', 'join', 'continue'] as const;

interface StartScreenProps {
  readonly t: Translate;
  readonly version: string;
  readonly language: Language;
  readonly saveFailed: boolean;
  readonly onLanguageChange: (language: Language) => void;
}

export function StartScreen({
  t,
  version,
  language,
  saveFailed,
  onLanguageChange,
}: StartScreenProps): ReactElement {
  return (
    <main className="start">
      <header>
        <h1>MapTool Lite</h1>
        <p>{t('app.tagline')}</p>
      </header>

      <nav className="start-actions">
        {START_ACTIONS.map((action) => (
          <button key={action} type="button" className="start-action" disabled>
            <span className="start-action-title">{t(`start.${action}.title`)}</span>
            <span className="start-action-status">{t('start.inDevelopment')}</span>
            <span className="start-action-hint">{t(`start.${action}.hint`)}</span>
          </button>
        ))}
      </nav>

      <footer>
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
        <span className="version">{t('app.version', { version })}</span>
        {saveFailed && <p role="alert">{t('settings.saveFailed')}</p>}
      </footer>
    </main>
  );
}
