import type { ReactElement } from 'react';
import type { GameState } from '@shared/game/state';
import type { Translate } from '../App';
import type { GameClient } from '../game/game-client';
import { PICTURE_TYPES, pickFiles } from '../ui';
import { HandoutCard } from './HandoutCard';
import type { HandoutImport } from './use-handout-import';
import './images-panel.css';

interface ImagesPanelProps {
  readonly t: Translate;
  readonly client: GameClient;
  readonly state: GameState;
  readonly handoutImport: HandoutImport;
  readonly onOpen: (id: string) => void;
}

/** Pictures the Master keeps at hand to show to the players; files dropped here are added. */
export function ImagesPanel({
  t,
  client,
  state,
  handoutImport,
  onOpen,
}: ImagesPanelProps): ReactElement {
  const { isRunning, failures } = handoutImport;
  const handouts = Object.values(state.handouts).sort((a, b) => b.order - a.order);
  return (
    <section className="panel-section">
      <button
        type="button"
        className="primary"
        disabled={isRunning}
        onClick={() => {
          pickFiles(PICTURE_TYPES, (files) => void handoutImport.add(files));
        }}
      >
        {t(isRunning ? 'images.adding' : 'images.add')}
      </button>
      <p className="hint">{t('images.addHint')}</p>
      {failures.length > 0 && (
        <div className="images-failures" role="alert">
          {failures.map(({ id, fileName, reason }) => (
            <p key={id}>{t(`images.failure.${reason}`, { name: fileName })}</p>
          ))}
          <button type="button" onClick={handoutImport.dismissFailures}>
            {t('common.close')}
          </button>
        </div>
      )}
      <ul className="images-list">
        {handouts.map((handout) => (
          <HandoutCard
            key={handout.id}
            t={t}
            client={client}
            handout={handout}
            players={state.players}
            onOpen={() => {
              onOpen(handout.id);
            }}
          />
        ))}
      </ul>
    </section>
  );
}
