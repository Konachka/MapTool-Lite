import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { translate, type MessageKey } from '@shared/locale';
import type { Settings } from '@shared/settings';
import { CreatureLibrary } from './creatures/CreatureLibrary';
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

const WRITE_DELAY_MS = 150;

export function App({ version, initialSettings }: AppProps): ReactElement {
  const [settings, setSettings] = useState(initialSettings);
  const latestSettings = useRef(initialSettings);
  const [saveFailed, setSaveFailed] = useState(false);
  const [screen, setScreen] = useState<Screen>({ name: 'start' });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [creaturesOpen, setCreaturesOpen] = useState(false);
  const { language } = settings;
  const t: Translate = (key, params) => translate(language, key, params);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const writing = useRef<number>(undefined);
  const writeSettings = useCallback(async (): Promise<void> => {
    try {
      await window.maptool.saveSettings(latestSettings.current);
      setSaveFailed(false);
    } catch (error) {
      console.error('Saving settings failed', error);
      setSaveFailed(true);
    }
  }, []);
  const storeSettings = useCallback(
    (patch: Partial<Settings>): void => {
      // Not from the last render: the window reports its full screen in the middle of other changes.
      const updated = { ...latestSettings.current, ...patch };
      latestSettings.current = updated;
      setSettings(updated);
      // A colour being picked changes many times a second; the disk needs only the last one.
      window.clearTimeout(writing.current);
      writing.current = window.setTimeout(() => void writeSettings(), WRITE_DELAY_MS);
    },
    [writeSettings],
  );
  useEffect(() => {
    const unsubscribe = window.maptool.onFullscreenChange((fullscreen) => {
      storeSettings({ fullscreen });
    });
    const writeNow = (): void => void writeSettings();
    window.addEventListener('pagehide', writeNow);
    return () => {
      unsubscribe();
      window.removeEventListener('pagehide', writeNow);
    };
  }, [storeSettings, writeSettings]);
  const changeSettings = async ({ fullscreen, ...patch }: Partial<Settings>): Promise<void> => {
    if (Object.keys(patch).length) storeSettings(patch);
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
        onOpenCreatures={() => {
          setCreaturesOpen(true);
        }}
        onLanguageChange={(next) => void changeSettings({ language: next })}
        onOpenSettings={() => {
          setSettingsOpen(true);
        }}
      />
      {creaturesOpen && (
        <CreatureLibrary
          t={t}
          language={language}
          onClose={() => {
            setCreaturesOpen(false);
          }}
        />
      )}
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
