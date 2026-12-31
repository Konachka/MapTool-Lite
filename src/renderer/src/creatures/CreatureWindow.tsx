import type { ReactElement } from 'react';
import type { Creature } from '@shared/game/state';
import type { Language } from '@shared/locale';
import type { Translate } from '../App';
import type { RollRequest } from '../table/DiceTray';
import { CreatureCard } from './CreatureCard';

interface CreatureWindowProps {
  readonly t: Translate;
  readonly language: Language;
  readonly creature: Creature;
  readonly onRoll: (roll: RollRequest) => void;
  readonly onClose: () => void;
}

/** The card of a monster on the map; stands beside the map like a character sheet. */
export function CreatureWindow({
  t,
  language,
  creature,
  onRoll,
  onClose,
}: CreatureWindowProps): ReactElement {
  return (
    <section
      className="sheet-window creature-window"
      aria-label={creature.name}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose();
      }}
    >
      <header className="row sheet-window-bar">
        <span className="grow">{creature.name}</span>
        <button type="button" autoFocus onClick={onClose}>
          {t('common.close')}
        </button>
      </header>
      <div className="sheet-window-body creature-window-body">
        <CreatureCard
          key={creature.id}
          t={t}
          language={language}
          creature={creature}
          onRoll={onRoll}
        />
      </div>
    </section>
  );
}
