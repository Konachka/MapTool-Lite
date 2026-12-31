import { useState, type ReactElement } from 'react';
import { assetUrl } from '@shared/assets';
import type { Handout } from '@shared/game/state';
import type { Translate } from '../App';
import { Modal } from '../ui';
import './handout-window.css';

interface HandoutWindowProps {
  readonly t: Translate;
  readonly handout: Handout;
  readonly onClose: () => void;
}

/** One picture over the whole table; a click beside it closes it as well. */
export function HandoutWindow({ t, handout, onClose }: HandoutWindowProps): ReactElement {
  const [failed, setFailed] = useState(false);
  // Players are not told the name.
  const title = handout.name || t('images.fromMaster');
  return (
    <Modal
      title={title}
      closeLabel={t('common.close')}
      className="handout-window"
      onClose={onClose}
    >
      <div
        className="handout-window-stage"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        {failed ? (
          <p role="alert">{t('images.notLoaded')}</p>
        ) : (
          <img
            src={assetUrl({ kind: 'image', imageId: handout.imageId })}
            alt={title}
            draggable={false}
            onError={() => {
              setFailed(true);
            }}
          />
        )}
      </div>
    </Modal>
  );
}
