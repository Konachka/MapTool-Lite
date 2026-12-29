import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import type { Language } from '@shared/locale';
import { deriveStats, type CharacterSheet } from '@shared/rules/character';
import type { RollMode } from '@shared/rules/dice';
import type { Translate } from '../App';
import { AttacksTab } from './AttacksTab';
import { MainTab } from './MainTab';
import { checkFormula, rollModeFor } from './sheet-actions';
import type { SheetPartProps, UpdateSheet } from './sheet-context';
import { SheetHeader } from './SheetHeader';
import { AbilitiesTab, EquipmentTab, NotesTab } from './TextTabs';
import './sheet.css';

interface CharacterSheetViewProps {
  readonly t: Translate;
  readonly language: Language;
  readonly sheet: CharacterSheet;
  readonly portraitUrl: string | undefined;
  readonly readOnly: boolean;
  readonly onChange: (patch: Partial<CharacterSheet>) => void;
  readonly onRoll: (roll: {
    readonly label: string;
    readonly formula: string;
    readonly mode: RollMode;
  }) => void;
  readonly onPickPortrait: () => void;
}

const TABS = ['main', 'attacks', 'abilities', 'equipment', 'notes'] as const;
type Tab = (typeof TABS)[number];

const TAB_CONTENT: Readonly<Record<Tab, (props: SheetPartProps) => ReactElement>> = {
  main: MainTab,
  attacks: AttacksTab,
  abilities: AbilitiesTab,
  equipment: EquipmentTab,
  notes: NotesTab,
};

const TAB_KEYS: Readonly<Record<string, (index: number) => number>> = {
  ArrowLeft: (index) => (index + TABS.length - 1) % TABS.length,
  ArrowRight: (index) => (index + 1) % TABS.length,
  Home: () => 0,
  End: () => TABS.length - 1,
};

/** The longest label that the dice.roll command accepts. */
const ROLL_LABEL_LENGTH = 200;

/**
 * Fills the height of its parent. Give it `key={characterId}`: text that is still being typed is
 * sent when the sheet disappears, and must not end up in the next character shown here.
 */
export function CharacterSheetView({
  t,
  language,
  sheet,
  portraitUrl,
  readOnly,
  onChange,
  onRoll,
  onPickPortrait,
}: CharacterSheetViewProps): ReactElement {
  const [tab, setTab] = useState<Tab>('main');
  const [mode, setMode] = useState<RollMode>('normal');
  const id = useId();
  const tabs = useRef<HTMLDivElement>(null);
  const newest = useRef(sheet);
  const report = useRef(onChange);

  useLayoutEffect(() => {
    newest.current = sheet;
  }, [sheet]);
  useLayoutEffect(() => {
    report.current = onChange;
  }, [onChange]);

  // A patch replaces whole fields such as `texts`, and the answer from the host takes a moment:
  // without `newest`, the second of two quick changes would bring the old value of the first back.
  const update = useCallback<UpdateSheet>((change) => {
    const patch = change(newest.current);
    newest.current = { ...newest.current, ...patch };
    report.current(patch);
  }, []);

  const roll = (label: string, formula: string, rollMode: RollMode): void => {
    onRoll({ label: label.slice(0, ROLL_LABEL_LENGTH), formula, mode: rollMode });
  };

  const part: SheetPartProps = {
    t,
    language,
    sheet,
    stats: deriveStats(sheet),
    readOnly,
    update,
    rollCheck: (label, bonus, keys) => {
      roll(label, checkFormula(bonus, language), rollModeFor(mode, keys));
    },
    rollDamage: (label, formula) => {
      roll(label, formula, 'normal');
    },
  };

  const moveTab = (event: KeyboardEvent): void => {
    const index = TAB_KEYS[event.key]?.(TABS.indexOf(tab));
    const next = index === undefined ? undefined : TABS[index];
    if (index === undefined || !next) return;
    event.preventDefault();
    setTab(next);
    tabs.current?.querySelectorAll('button')[index]?.focus();
  };

  const Content = TAB_CONTENT[tab];
  return (
    <article className="sheet" aria-label={sheet.name || t('sheet.title')}>
      <SheetHeader
        {...part}
        portraitUrl={portraitUrl}
        mode={mode}
        onModeChange={setMode}
        onPickPortrait={onPickPortrait}
      />
      <div
        ref={tabs}
        className="sheet-tabs"
        role="tablist"
        aria-label={t('sheet.title')}
        onKeyDown={moveTab}
      >
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`${id}-${name}`}
            aria-selected={name === tab}
            aria-controls={`${id}-panel`}
            tabIndex={name === tab ? 0 : -1}
            onClick={() => {
              setTab(name);
            }}
          >
            {t(`sheet.tab.${name}`)}
          </button>
        ))}
      </div>
      <div
        key={tab}
        className="sheet-panel"
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${tab}`}
        tabIndex={-1}
      >
        <Content {...part} />
      </div>
    </article>
  );
}
