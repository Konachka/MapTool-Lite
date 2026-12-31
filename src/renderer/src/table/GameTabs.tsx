import {
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import type { Translate } from '../App';
import { EdgePanel } from './EdgePanel';
import './panels.css';

export type GameTab = 'scenes' | 'tokens' | 'characters' | 'battle' | 'images' | 'journal';

interface GameTabsProps {
  readonly t: Translate;
  readonly tabs: readonly GameTab[];
  readonly tab: GameTab;
  /** Must keep its identity between renders. */
  readonly onTabChange: (tab: GameTab) => void;
  /** Keeps the panel open; other tabs show only while the mouse is on the panel. */
  readonly pinnedTab: GameTab | undefined;
  /** Takes files dropped on it; dragging one over its label opens it. */
  readonly dropTab: GameTab | undefined;
  readonly onDropFiles: (files: readonly File[]) => void;
  readonly children: ReactNode;
}

/** The way from the panel to the map crosses the tabs, which must not switch what is shown. */
const DWELL_MS = 120;

const EDITED_FIELD =
  ':is(input:not([type="checkbox"], [type="radio"], [type="range"]), select, textarea):focus';

const SOFT_HYPHEN = '\u00AD';

const hasFiles = ({ dataTransfer }: DragEvent): boolean => dataTransfer.types.includes('Files');

/** Where a key leads from the tab at `index`. */
const TARGETS: Readonly<Record<string, (index: number, count: number) => number>> = {
  ArrowDown: (index, count) => (index + 1) % count,
  ArrowUp: (index, count) => (index + count - 1) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
};

/** The panel at the right edge; every tab stands at the edge itself and opens it when hovered. */
export function GameTabs({
  t,
  tabs,
  tab,
  onTabChange,
  pinnedTab,
  dropTab,
  onDropFiles,
  children,
}: GameTabsProps): ReactElement {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const dwell = useRef<number>(undefined);
  /** The browser does not notice the mouse over the panel while something is being dragged. */
  const [drag, setDrag] = useState<'over' | 'dropped'>();
  const cancelDwell = (): void => {
    window.clearTimeout(dwell.current);
  };

  useEffect(() => cancelDwell, []);
  useEffect(() => {
    if (pinnedTab) onTabChange(pinnedTab);
  }, [pinnedTab, onTabChange]);

  useEffect(() => {
    if (!drag) return undefined;
    // The mouse is heard again only after the drag, and from then on hovering keeps the panel open.
    const release = (): void => {
      setDrag(undefined);
    };
    document.addEventListener('pointermove', release);
    return () => {
      document.removeEventListener('pointermove', release);
    };
  }, [drag]);

  // Switching removes the field, and what was typed into it would be lost.
  const isEditing = (): boolean => Boolean(content.current?.querySelector(EDITED_FIELD));

  const hover = ({ currentTarget, relatedTarget }: PointerEvent, option: GameTab): void => {
    cancelDwell();
    const cameFromPanel =
      relatedTarget instanceof Node &&
      Boolean(currentTarget.closest('.edge')?.contains(relatedTarget));
    const show = (): void => {
      if (!isEditing()) onTabChange(option);
    };
    if (cameFromPanel) dwell.current = window.setTimeout(show, DWELL_MS);
    else show();
  };

  const openForDrop = (event: DragEvent, option: GameTab): void => {
    if (option !== dropTab || !hasFiles(event)) return;
    // Leaving a field is what saves it.
    if (isEditing() && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onTabChange(option);
    setDrag('over');
  };
  const returnToPinned = (): void => {
    if (pinnedTab && !isEditing()) onTabChange(pinnedTab);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const index = TARGETS[event.key]?.(tabs.indexOf(tab), tabs.length);
    const next = index === undefined ? undefined : tabs[index];
    if (index === undefined || !next) return;
    event.preventDefault();
    // The same arrows move the selected tokens.
    event.stopPropagation();
    onTabChange(next);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[index]?.focus();
  };

  return (
    <EdgePanel
      side="right"
      label={t('panel.game')}
      pinned={pinnedTab !== undefined || drag !== undefined}
      ownTabs
      onLeave={returnToPinned}
      onDragEnter={(event) => {
        openForDrop(event, tab);
      }}
      onDragLeave={({ currentTarget, relatedTarget }) => {
        if (!drag || (relatedTarget instanceof Node && currentTarget.contains(relatedTarget)))
          return;
        setDrag(undefined);
        returnToPinned();
      }}
      onDrop={(event) => {
        if (tab !== dropTab) return;
        event.preventDefault();
        // The table takes a file for a map.
        event.stopPropagation();
        setDrag('dropped');
        onDropFiles([...event.dataTransfer.files]);
      }}
    >
      <div
        ref={list}
        className="panels-tabs"
        role="tablist"
        aria-label={t('panel.game')}
        aria-orientation="vertical"
        onKeyDown={onKeyDown}
      >
        {tabs.map((option) => (
          <button
            key={option}
            id={`${id}-${option}`}
            type="button"
            role="tab"
            // Without the soft hyphens, which some screen readers read out.
            aria-label={t(`tab.${option}`).replaceAll(SOFT_HYPHEN, '')}
            aria-selected={tab === option}
            aria-controls={`${id}-panel`}
            tabIndex={tab === option ? 0 : -1}
            onPointerEnter={(event) => {
              hover(event, option);
            }}
            onDragEnter={(event) => {
              openForDrop(event, option);
            }}
            onPointerLeave={cancelDwell}
            onClick={() => {
              cancelDwell();
              onTabChange(option);
            }}
          >
            {t(`tab.${option}`)}
          </button>
        ))}
      </div>
      <div
        ref={content}
        id={`${id}-panel`}
        className="panels-content"
        data-drop={drag === 'over'}
        role="tabpanel"
        aria-labelledby={`${id}-${tab}`}
      >
        {children}
      </div>
    </EdgePanel>
  );
}
