import type { ReactElement, ReactNode } from 'react';

interface EdgePanelProps {
  readonly side: 'left' | 'right';
  /** Shown on the small tab that marks where the panel hides. */
  readonly label: string;
  /** Keeps the panel open, for messages the user must not miss. */
  readonly pinned?: boolean;
  readonly children: ReactNode;
}

/**
 * A panel that slides in when the mouse reaches the edge of the window. Opening is done in CSS: it
 * also stays open while a field inside is being edited or reached from the keyboard.
 */
export function EdgePanel({ side, label, pinned = false, children }: EdgePanelProps): ReactElement {
  return (
    <aside className="edge" data-side={side} data-pinned={pinned} aria-label={label}>
      <span className="edge-tab" aria-hidden="true">
        {label}
      </span>
      <div className="edge-content">{children}</div>
    </aside>
  );
}
