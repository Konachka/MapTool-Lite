import type { HTMLAttributes, PointerEvent, ReactElement, ReactNode } from 'react';

interface EdgePanelProps extends Pick<
  HTMLAttributes<HTMLElement>,
  'onDragEnter' | 'onDragLeave' | 'onDrop'
> {
  readonly side: 'left' | 'right' | 'bottom';
  /** Shown on the small tab that marks where the panel hides. */
  readonly label: string;
  /** Keeps the panel open, for messages the user must not miss. */
  readonly pinned?: boolean;
  /** The content brings its own tabs that mark the place, instead of the one with the label. */
  readonly ownTabs?: boolean;
  readonly onLeave?: () => void;
  readonly children: ReactNode;
}

/** Fields that are typed into or open a pop-up of their own; the panel waits until they are done. */
const FIELDS_IN_USE =
  'input[type="number"], input[type="color"], input[type="text"], input[type="search"], select';

/** A button keeps the focus after a click, which would hold the panel open over the map. */
function releaseFocus({ currentTarget }: PointerEvent<HTMLElement>): void {
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement) || !currentTarget.contains(focused)) return;
  if (!focused.matches(FIELDS_IN_USE)) focused.blur();
}

/**
 * A panel that slides in when the mouse reaches the edge of the window. Opening is done in CSS: it
 * also stays open while a field inside is being edited or reached from the keyboard.
 */
export function EdgePanel({
  side,
  label,
  pinned = false,
  ownTabs = false,
  onLeave,
  children,
  ...dragHandlers
}: EdgePanelProps): ReactElement {
  return (
    <aside
      {...dragHandlers}
      className="edge"
      data-side={side}
      data-pinned={pinned}
      data-own-tabs={ownTabs}
      aria-label={label}
      onPointerLeave={(event) => {
        releaseFocus(event);
        onLeave?.();
      }}
    >
      {!ownTabs && (
        <span className="edge-tab" aria-hidden="true">
          {label}
        </span>
      )}
      <div className="edge-content">{children}</div>
    </aside>
  );
}
