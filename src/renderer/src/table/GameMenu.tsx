import type { ReactElement } from 'react';
import type { Translate } from '../App';
import { Modal } from '../ui';
import './game-menu.css';

interface GameMenuProps {
  readonly t: Translate;
  readonly isMaster: boolean;
  readonly onClose: () => void;
  readonly onOpen: (dialog: 'saves' | 'settings') => void;
  readonly onExit: () => void;
}

/** What concerns the program rather than the map; Esc opens and closes it. */
export function GameMenu({ t, isMaster, onClose, onOpen, onExit }: GameMenuProps): ReactElement {
  return (
    <Modal
      title={t('table.menu')}
      closeLabel={t('common.close')}
      className="game-menu"
      onClose={onClose}
    >
      <button type="button" className="primary" onClick={onClose}>
        {t('table.continue')}
      </button>
      {isMaster && (
        <button
          type="button"
          onClick={() => {
            onOpen('saves');
          }}
        >
          {t('saves.title')}
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          onOpen('settings');
        }}
      >
        {t('settings.title')}
      </button>
      <button type="button" onClick={onExit}>
        {t('table.back')}
      </button>
    </Modal>
  );
}
