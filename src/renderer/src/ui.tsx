import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import type { Translate } from './App';
import './confirm.css';

interface ConfirmButtonProps {
  readonly t: Translate;
  readonly label: string;
  /** For what is worth a warning; otherwise only "Are you sure?" with a yes and a no. */
  readonly question?: string;
  readonly confirmLabel?: string;
  readonly className?: string;
  readonly children?: ReactNode;
  readonly onConfirm: () => void;
}

/**
 * A button that asks once more before doing something that hurts. The question floats beside the
 * button, so nothing around it moves; a click elsewhere takes it away.
 */
export function ConfirmButton({
  t,
  label,
  question,
  confirmLabel = t(question ? 'common.delete' : 'common.yes'),
  className,
  children,
  onConfirm,
}: ConfirmButtonProps): ReactElement {
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  const refusal = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const close = (): void => {
    popover.current?.hidePopover();
  };
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={children ? label : undefined}
        title={label}
        popoverTarget={id}
      >
        {children ?? label}
      </button>
      <div
        ref={popover}
        id={id}
        popover="auto"
        className="confirm"
        data-brief={!question}
        role="alertdialog"
        aria-label={question ?? label}
        tabIndex={-1}
        onBeforeToggle={(event) => {
          setAsking(event.newState === 'open');
        }}
        onToggle={(event) => {
          if (event.newState === 'open') refusal.current?.focus();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          // A dialog around the button would close as well.
          event.preventDefault();
          event.stopPropagation();
          close();
        }}
      >
        {asking && (
          <>
            <p>{question ?? t('common.sure')}</p>
            <div className="confirm-answers">
              <button
                type="button"
                className="danger"
                onClick={() => {
                  close();
                  onConfirm();
                }}
              >
                {confirmLabel}
              </button>
              <button ref={refusal} type="button" onClick={close}>
                {t(question ? 'common.cancel' : 'common.no')}
              </button>
            </div>
          </>
        )}
      </div>
    </>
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

export const PICTURE_TYPES = 'image/png,image/jpeg,image/webp';

const MAX_NAME = 200;

export const nameOfFile = ({ name }: File): string =>
  (name.slice(0, name.lastIndexOf('.')) || name).slice(0, MAX_NAME);

function openPicker(
  accept: string,
  multiple: boolean,
  onPick: (files: readonly File[]) => void,
): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.multiple = multiple;
  input.hidden = true;
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    input.remove();
    if (files.length) onPick(files);
  });
  input.addEventListener('cancel', () => {
    input.remove();
  });
  // Outside the page the browser may discard the field while the user is still choosing.
  document.body.append(input);
  input.click();
}

/** Opens the system's file picker and hands over what was chosen. */
export function pickFile(accept: string, onPick: (file: File) => void): void {
  openPicker(accept, false, ([file]) => {
    if (file) onPick(file);
  });
}

export function pickFiles(accept: string, onPick: (files: readonly File[]) => void): void {
  openPicker(accept, true, onPick);
}
