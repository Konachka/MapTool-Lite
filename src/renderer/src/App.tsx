import { useEffect, useState, type ReactElement } from 'react';
import { translate, type Language, type MessageKey } from '@shared/i18n';
import type { Settings } from '@shared/settings';
import { StartScreen } from './StartScreen';

export type Translate = (key: MessageKey, params?: Readonly<Record<string, string>>) => string;

interface AppProps {
  readonly version: string;
  readonly initialSettings: Settings;
}

export function App({ version, initialSettings }: AppProps): ReactElement {
  const [settings, setSettings] = useState(initialSettings);
  const [saveFailed, setSaveFailed] = useState(false);
  const { language } = settings;
  const t: Translate = (key, params) => translate(language, key, params);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const changeLanguage = async (next: Language): Promise<void> => {
    const updated = { ...settings, language: next };
    setSettings(updated);
    try {
      await window.maptool.saveSettings(updated);
      setSaveFailed(false);
    } catch (error) {
      console.error('Saving settings failed', error);
      setSaveFailed(true);
    }
  };

  return (
    <StartScreen
      t={t}
      version={version}
      language={language}
      saveFailed={saveFailed}
      onLanguageChange={(next) => void changeLanguage(next)}
    />
  );
}
