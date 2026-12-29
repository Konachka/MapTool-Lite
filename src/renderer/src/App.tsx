import { useEffect, useState, type ReactElement } from 'react';
import { translate, type MessageKey } from '@shared/i18n';
import type { Settings } from '@shared/settings';
import { GameClient } from './game/game-client';
import { CampaignScreen } from './start/CampaignScreen';
import { JoinScreen } from './start/JoinScreen';
import { StartScreen } from './start/StartScreen';
import { TableScreen } from './table/TableScreen';

export type Translate = (key: MessageKey, params?: Readonly<Record<string, string>>) => string;

interface AppProps {
  readonly version: string;
  readonly initialSettings: Settings;
}

type Screen =
  | { readonly name: 'start' }
  | { readonly name: 'campaigns' }
  | { readonly name: 'join' }
  | { readonly name: 'table'; readonly client: GameClient; readonly recovered: boolean };

export function App({ version, initialSettings }: AppProps): ReactElement {
  const [settings, setSettings] = useState(initialSettings);
  const [saveFailed, setSaveFailed] = useState(false);
  const [screen, setScreen] = useState<Screen>({ name: 'start' });
  const { language } = settings;
  const t: Translate = (key, params) => translate(language, key, params);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const changeSettings = async (patch: Partial<Settings>): Promise<void> => {
    const updated = { ...settings, ...patch };
    setSettings(updated);
    try {
      await window.maptool.saveSettings(updated);
      setSaveFailed(false);
    } catch (error) {
      console.error('Saving settings failed', error);
      setSaveFailed(true);
    }
  };
  const goTo = (name: 'start' | 'campaigns' | 'join') => () => {
    setScreen({ name });
  };

  if (screen.name === 'table') {
    const { client, recovered } = screen;
    const leave = async (): Promise<void> => {
      setScreen({ name: 'start' });
      client.dispose();
      await window.maptool.leaveGame();
    };
    return (
      <TableScreen
        t={t}
        settings={settings}
        client={client}
        recovered={recovered}
        onSettingsChange={(patch) => void changeSettings(patch)}
        onExit={() => void leave()}
      />
    );
  }
  if (screen.name === 'campaigns') {
    return (
      <CampaignScreen
        t={t}
        language={language}
        onBack={goTo('start')}
        onOpened={(client, recovered) => {
          setScreen({ name: 'table', client, recovered });
        }}
      />
    );
  }
  if (screen.name === 'join') {
    return (
      <JoinScreen
        t={t}
        settings={settings}
        onRemember={(patch) => void changeSettings(patch)}
        onBack={goTo('start')}
        onJoined={(client) => {
          setScreen({ name: 'table', client, recovered: false });
        }}
      />
    );
  }
  return (
    <StartScreen
      t={t}
      version={version}
      language={language}
      saveFailed={saveFailed}
      onPlay={goTo('campaigns')}
      onJoin={goTo('join')}
      onLanguageChange={(next) => void changeSettings({ language: next })}
    />
  );
}
