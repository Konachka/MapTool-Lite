import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { translate, type MessageKey } from '@shared/locale';
import type { Settings } from '@shared/settings';
import { GameClient } from './game/game-client';
import { SkinPicker } from './dice/SkinPicker';
import { SettingsDialog } from './settings/SettingsDialog';
import { CampaignScreen } from './start/CampaignScreen';
import { JoinScreen } from './start/JoinScreen';
import { StartScreen } from './start/StartScreen';
import { DEFAULT_FRAME_COLOR } from './table/new-token';
import { TableScreen } from './table/TableScreen';

export type Translate = (key: MessageKey, params?: Readonly<Record<string, string>>) => string;

interface AppProps {
  readonly version: string;
  readonly initialSettings: Settings;
}

type Menu = 'start' | 'campaigns' | 'join';
type Screen =
  | { readonly name: Menu }
  | { readonly name: 'table'; readonly client: GameClient; readonly recovered: boolean };

export function App({ version, initialSettings }: AppProps): ReactElement {
  const [settings, setSettings] = useState(initialSettings);
  const latestSettings = useRef(initialSettings);
  const [saveFailed, setSaveFailed] = useState(false);
  const [screen, setScreen] = useState<Screen>({ name: 'start' });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { language } = settings;
  const t: Translate = (key, params) => translate(language, key, params);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const storeSettings = useCallback(async (patch: Partial<Settings>): Promise<void> => {
    // Not from the last render: the window reports its full screen in the middle of other changes.
    const updated = { ...latestSettings.current, ...patch };
    latestSettings.current = updated;
    setSettings(updated);
    try {
      await window.maptool.saveSettings(updated);
      setSaveFailed(false);
    } catch (error) {
      console.error('Saving settings failed', error);
      setSaveFailed(true);
    }
  }, []);
  useEffect(
    () => window.maptool.onFullscreenChange((fullscreen) => void storeSettings({ fullscreen })),
    [storeSettings],
  );
  const changeSettings = async ({ fullscreen, ...patch }: Partial<Settings>): Promise<void> => {
    if (Object.keys(patch).length) await storeSettings(patch);
    // Stored when the window reports back, so the setting never says what did not happen.
    if (fullscreen !== undefined) await window.maptool.setFullscreen(fullscreen);
  };
  const goTo = (name: Menu) => () => {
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
        saveFailed={saveFailed}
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
    <>
      <StartScreen
        t={t}
        version={version}
        language={language}
        saveFailed={saveFailed}
        onPlay={goTo('campaigns')}
        onJoin={goTo('join')}
        onLanguageChange={(next) => void changeSettings({ language: next })}
        onOpenSettings={() => {
          setSettingsOpen(true);
        }}
      />
      {settingsOpen && (
        <SettingsDialog
          t={t}
          settings={settings}
          saveFailed={saveFailed}
          skinPicker={
            <SkinPicker
              t={t}
              value={settings.diceSkin}
              playerColor={DEFAULT_FRAME_COLOR}
              onChange={(diceSkin) => void changeSettings({ diceSkin })}
            />
          }
          onChange={(patch) => void changeSettings(patch)}
          onClose={() => {
            setSettingsOpen(false);
          }}
        />
      )}
    </>
  );
}
