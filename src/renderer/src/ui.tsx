import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import type { Translate } from './App';

interface ConfirmButtonProps {
  readonly t: Translate;
  readonly label: string;
  readonly question: string;
  readonly confirmLabel?: string;
  readonly className?: string;
  readonly children?: ReactNode;
  readonly onConfirm: () => void;
}

/** A button that asks once more, in place, before doing something that hurts. */
export function ConfirmButton({
  t,
  label,
  question,
  confirmLabel = t('common.delete'),
  className,
  children,
  onConfirm,
}: ConfirmButtonProps): ReactElement {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        className={className}
        aria-label={children ? label : undefined}
        title={label}
        onClick={() => {
          setAsking(true);
        }}
      >
        {children ?? label}
      </button>
    );
  }
  return (
    <div
      className="confirm"
      role="alertdialog"
      aria-label={question}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        setAsking(false);
      }}
    >
      <p>{question}</p>
      <div className="row">
        <button
          type="button"
          className="danger"
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          autoFocus
          onClick={() => {
            setAsking(false);
          }}
        >
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}

interface ModalProps {
  readonly title: string;
  readonly closeLabel: string;
  readonly className?: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

export function Modal({
  title,
  closeLabel,
  className = '',
  onClose,
  children,
}: ModalProps): ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);
  useLayoutEffect(() => {
    // On the window, because the focus falls back to the page when a focused field disappears.
    // The browser's own handling closes a dialog without asking when the last click is too old.
    const closeOnEscape = (event: KeyboardEvent): void => {
      const topmost = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
      if (event.key !== 'Escape' || event.defaultPrevented || topmost !== ref.current) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [onClose]);
  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-label={title}
      onCancel={(event) => {
        // Only the owner removes the dialog. Pickers inside bubble a cancel of their own.
        if (event.target !== ref.current) return;
        event.preventDefault();
        onClose();
      }}
    >
      <header className="modal-header">
        <h2>{title}</h2>
        <button type="button" onClick={onClose}>
          {closeLabel}
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function TrashIcon(): ReactElement {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 4h12M6 4V2h4v2M3.5 4l.7 10h7.6l.7-10M6.5 7v4.5M9.5 7v4.5" />
    </svg>
  );
}

/** Opens the system's file picker and hands over what was chosen. */
export function pickFile(accept: string, onPick: (file: File) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.hidden = true;
  input.addEventListener('change', () => {
    const file = input.files?.item(0);
    input.remove();
    if (file) onPick(file);
  });
  input.addEventListener('cancel', () => {
    input.remove();
  });
  // Outside the page the browser may discard the field while the user is still choosing.
  document.body.append(input);
  input.click();
}
