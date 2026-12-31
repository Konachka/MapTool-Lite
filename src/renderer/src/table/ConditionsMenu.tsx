import { useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { CONDITIONS, type Condition } from '@shared/rules/conditions';
import type { Translate } from '../App';
import { ConditionIcon } from '../conditions/ConditionIcon';
import './conditions-menu.css';

interface ConditionsMenuProps {
  readonly t: Translate;
  readonly active: readonly Condition[];
  readonly onToggle: (condition: Condition) => void;
}

const SCREEN_MARGIN = 8;
/** From the button, past the edge of the menu it is in. */
const GAP = 20;
const SHOWN_ICONS = 5;

/** A button with the active conditions, and next to the menu a window to change them in. */
export function ConditionsMenu({ t, active, onToggle }: ConditionsMenuProps): ReactElement {
  const [isOpen, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const rest = active.length - SHOWN_ICONS;

  useLayoutEffect(() => {
    if (!isOpen || !popup.current || !button.current) return;
    const anchor = button.current.getBoundingClientRect();
    const { style } = popup.current;
    const { width, height } = popup.current.getBoundingClientRect();
    const right = anchor.right + GAP;
    const left = anchor.left - GAP - width;
    const lastLeft = window.innerWidth - width - SCREEN_MARGIN;
    const lastTop = window.innerHeight - height - SCREEN_MARGIN;
    // Where neither side has room for all of it, it covers the menu rather than leave the screen.
    const isOnRight = right <= lastLeft || right - lastLeft <= SCREEN_MARGIN - left;
    const beside = isOnRight ? Math.min(right, lastLeft) : Math.max(SCREEN_MARGIN, left);
    style.left = `${beside}px`;
    style.top = `${Math.max(SCREEN_MARGIN, Math.min(anchor.top, lastTop))}px`;
  }, [isOpen]);

  return (
    <div
      onKeyDown={(event) => {
        if (!isOpen || event.key !== 'Escape') return;
        // The next press is for the menu of the token.
        event.preventDefault();
        event.stopPropagation();
        button.current?.focus();
        setOpen(false);
      }}
      onBlur={({ relatedTarget, currentTarget }) => {
        // No target at all means that the whole window has lost the focus.
        if (relatedTarget && !currentTarget.contains(relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className="conditions-button"
        aria-haspopup="true"
        aria-expanded={isOpen}
        title={active.map((condition) => t(`sheet.condition.${condition}`)).join(', ')}
        onClick={() => {
          setOpen(!isOpen);
        }}
      >
        <span>{t('sheet.conditions')}</span>
        <span className="conditions-active">
          {active.slice(0, SHOWN_ICONS).map((condition) => (
            <ConditionIcon key={condition} condition={condition} />
          ))}
          {rest > 0 && `+${rest}`}
        </span>
      </button>
      {isOpen && (
        <div
          ref={popup}
          className="conditions-popup"
          role="group"
          aria-label={t('sheet.conditions')}
          tabIndex={-1}
        >
          {CONDITIONS.map((condition) => (
            <button
              key={condition}
              type="button"
              aria-pressed={active.includes(condition)}
              onClick={() => {
                onToggle(condition);
              }}
            >
              <ConditionIcon condition={condition} />
              {t(`sheet.condition.${condition}`)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
