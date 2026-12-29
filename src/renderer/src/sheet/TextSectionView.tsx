import { useRef, useState, type ReactElement } from 'react';
import { splitBold } from '@shared/bold-text';
import type { TextSection } from '@shared/rules/character';
import type { SheetPartProps } from './sheet-context';
import { useDraft } from './use-draft';

const TEXT_LENGTH = 100_000;

interface TextSectionViewProps extends SheetPartProps {
  readonly section: TextSection;
}

function BoldText({ text }: { readonly text: string }): ReactElement {
  return (
    <>
      {text.split('\n').map((line, index) => (
        <span key={index} className="sheet-line">
          {splitBold(line).map((run, place) =>
            run.bold ? <strong key={place}>{run.text}</strong> : run.text,
          )}
          {'\n'}
        </span>
      ))}
    </>
  );
}

export function TextSectionView({
  t,
  sheet,
  readOnly,
  update,
  section,
}: TextSectionViewProps): ReactElement {
  const [editing, setEditing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const stored = sheet.texts[section];
  const { text, edit, finish } = useDraft(stored, (value) => {
    update(({ texts }) => ({ texts: { ...texts, [section]: value } }));
  });
  const title = t(`sheet.text.${section}`);
  const open = editing && !readOnly;

  const close = (): void => {
    finish();
    setEditing(false);
  };

  return (
    <section className="sheet-section">
      <div className="sheet-section-title">
        <h3>{title}</h3>
        {!readOnly && (
          <button
            ref={button}
            type="button"
            className="sheet-link"
            aria-label={`${open ? t('sheet.done') : t('sheet.edit')}: ${title}`}
            onMouseDown={(event) => {
              // Otherwise the field loses focus and closes first, and the click opens it again.
              if (open) event.preventDefault();
            }}
            onClick={() => {
              if (open) button.current?.focus();
              else setEditing(true);
            }}
          >
            {open ? t('sheet.done') : t('sheet.edit')}
          </button>
        )}
      </div>
      {open ? (
        <>
          <textarea
            className="sheet-textarea"
            aria-label={title}
            autoFocus
            value={text}
            maxLength={TEXT_LENGTH}
            onChange={(event) => {
              edit(event.target.value);
            }}
            onBlur={close}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.stopPropagation();
              button.current?.focus();
            }}
          />
          <p className="sheet-hint">{t('sheet.text.boldHint')}</p>
        </>
      ) : (
        <div
          className="sheet-text"
          data-editable={!readOnly}
          onClick={() => {
            // Selecting text to copy it also ends in a click.
            if (!readOnly && window.getSelection()?.isCollapsed !== false) setEditing(true);
          }}
        >
          {stored.trim() ? (
            <BoldText text={stored} />
          ) : (
            <span className="sheet-hint">
              {t(readOnly ? 'sheet.text.empty' : 'sheet.text.emptyEditable')}
            </span>
          )}
        </div>
      )}
    </section>
  );
}
