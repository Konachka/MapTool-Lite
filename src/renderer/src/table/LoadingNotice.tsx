import { useEffect, useState, type ReactElement } from 'react';
import { activeScene, CAMPAIGN_KEY, type GameState } from '@shared/game/state';
import type { Translate } from '../App';
import './loading.css';

interface LoadingNoticeProps {
  readonly t: Translate;
  readonly state: GameState;
}

const DONE_FOR_MS = 2500;

/** Shows the Master who still waits for the map, and for a moment that everybody has it. */
export function LoadingNotice({ t, state }: LoadingNoticeProps): ReactElement | null {
  const sceneId = activeScene(state)?.id;
  const isOpen = sceneId !== undefined && !state.campaign[CAMPAIGN_KEY]?.curtain;
  const players = Object.values(state.players)
    .filter(({ accepted, online }) => accepted && online)
    .map(({ id, name, loadedSceneId }) => ({ id, name, isLoaded: loadedSceneId === sceneId }));
  const isWaiting = isOpen && players.some(({ isLoaded }) => !isLoaded);

  const [isShown, setIsShown] = useState(isWaiting);
  if (isWaiting && !isShown) setIsShown(true);
  useEffect(() => {
    if (isWaiting || !isShown) return undefined;
    const timer = window.setTimeout(() => {
      setIsShown(false);
    }, DONE_FOR_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isWaiting, isShown]);

  if (!isShown || !isOpen || !players.length) return null;
  return (
    <div className="notice-card loading-notice" role="status">
      <strong>{t(isWaiting ? 'loading.master' : 'loading.done')}</strong>
      <ul>
        {players.map(({ id, name, isLoaded }) => (
          <li key={id} data-loaded={isLoaded}>
            <span className={isLoaded ? 'loading-tick' : 'spinner'} aria-hidden="true" />
            <span className="loading-name">{name}</span>
            <span className="hint">{t(isLoaded ? 'loading.ready' : 'loading.waits')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
