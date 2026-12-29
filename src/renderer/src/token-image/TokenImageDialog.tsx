import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import type { Translate } from '../App';
import { renderToken, type Picture } from './picture';
import { TokenImageEditor, type TokenChoice, type TokenShape } from './TokenImageEditor';
import { usePicture } from './use-picture';
import './token-image.css';

interface TokenImageDialogProps {
  readonly t: Translate;
  /** PNG or JPEG chosen by the user. */
  readonly file: Blob;
  readonly initialShape: TokenShape;
  /** `#rrggbb` */
  readonly initialFrameColor: string;
  readonly onCancel: () => void;
  /** The image is a plain square: the mask and the frame are drawn by the table. */
  readonly onConfirm: (result: {
    readonly image: Blob;
    readonly shape: TokenShape;
    readonly frameColor: string;
  }) => void;
}

export function TokenImageDialog({
  t,
  file,
  initialShape,
  initialFrameColor,
  onCancel,
  onConfirm,
}: TokenImageDialogProps): ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const state = usePicture(file);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);

  const confirm = async (picture: Picture, choice: TokenChoice): Promise<void> => {
    const { area, shape, frameColor } = choice;
    setSaving(true);
    setSaveFailed(false);
    try {
      const image = await renderToken(picture, area);
      // The dialog may have been cancelled in the meantime.
      if (dialogRef.current) onConfirm({ image, shape, frameColor });
    } catch (error) {
      console.error('Rendering the token picture failed', error);
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="token-image"
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Closing is the owner's decision: it removes the dialog.
        event.preventDefault();
        onCancel();
      }}
      // Without a recent click the browser closes the dialog without asking first.
      onClose={() => {
        // The development build opens every dialog twice, so a late event may be about the first time.
        if (!dialogRef.current?.open) onCancel();
      }}
    >
      <h2 id={titleId}>{t('tokenImage.title')}</h2>
      {saveFailed && <p role="alert">{t('tokenImage.failed')}</p>}
      {state.status === 'ready' ? (
        <TokenImageEditor
          t={t}
          picture={state.picture}
          initialShape={initialShape}
          initialFrameColor={initialFrameColor}
          saving={saving}
          onCancel={onCancel}
          onConfirm={(choice) => void confirm(state.picture, choice)}
        />
      ) : (
        <>
          {state.status === 'failed' ? (
            <p role="alert">{t(`tokenImage.${state.reason}`)}</p>
          ) : (
            <p role="status">{t('tokenImage.loading')}</p>
          )}
          <div className="token-image-actions">
            <button type="button" onClick={onCancel}>
              {t('tokenImage.cancel')}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
