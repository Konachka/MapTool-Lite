import { useState, type ReactElement, type ReactNode } from 'react';
import { LANGUAGE_NAMES, LANGUAGES } from '@shared/locale';
import {
  DEFAULT_SETTINGS,
  DISTANCE_UNITS,
  INTERFACE_SCALE,
  TOKEN_NAMES,
  ZOOM_SPEED,
  type Settings,
} from '@shared/settings';
import type { Translate } from '../App';
import { ConfirmButton, Modal } from '../ui';
import { CONTROL_GROUPS } from './controls';
import { CheckField, ChoiceField, RangeField } from './fields';
import './settings.css';

interface SectionProps {
  readonly t: Translate;
  readonly settings: Settings;
  /** Applies at once: the window has no button to save. */
  readonly onChange: (patch: Partial<Settings>) => void;
}

interface SettingsDialogProps extends SectionProps {
  readonly saveFailed: boolean;
  readonly onClose: () => void;
  /** Shown under the switch of the 3D dice. */
  readonly skinPicker?: ReactNode;
}

const SECTIONS = ['general', 'map', 'dice', 'controls'] as const;
type Section = (typeof SECTIONS)[number];

const MAX_NAME_LENGTH = 40;
const PERCENT = 100;

export function SettingsDialog({
  t,
  settings,
  saveFailed,
  onChange,
  onClose,
  skinPicker,
}: SettingsDialogProps): ReactElement {
  const [section, setSection] = useState<Section>('general');
  const sections: Readonly<Record<Section, () => ReactElement>> = {
    general: () => <GeneralSection t={t} settings={settings} onChange={onChange} />,
    map: () => <MapSection t={t} settings={settings} onChange={onChange} />,
    dice: () => (
      <>
        <CheckField
          label={t('dice.animation')}
          checked={settings.diceAnimation}
          onChange={(diceAnimation) => {
            onChange({ diceAnimation });
          }}
        />
        {skinPicker}
      </>
    ),
    controls: () => <ControlsSection t={t} />,
  };
  return (
    <Modal
      title={t('settings.title')}
      closeLabel={t('common.close')}
      className="settings"
      onClose={onClose}
    >
      <div className="tabs settings-tabs" role="tablist">
        {SECTIONS.map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={section === option}
            onClick={() => {
              setSection(option);
            }}
          >
            {t(`settings.section.${option}`)}
          </button>
        ))}
      </div>
      {saveFailed && (
        <p className="notice" role="alert">
          {t('settings.saveFailed')}
        </p>
      )}
      <div
        key={section}
        className="settings-body"
        role="tabpanel"
        aria-label={t(`settings.section.${section}`)}
      >
        {sections[section]()}
      </div>
    </Modal>
  );
}

function GeneralSection({ t, settings, onChange }: SectionProps): ReactElement {
  const [folderFailed, setFolderFailed] = useState(false);
  const openData = async (): Promise<void> => {
    setFolderFailed(!(await window.maptool.openDataFolder()));
  };
  const reset = (): void => {
    const { language, playerName, lastAddress, lastCode } = settings;
    onChange({ ...DEFAULT_SETTINGS, language, playerName, lastAddress, lastCode });
  };
  return (
    <>
      <ChoiceField
        label={t('settings.language')}
        options={LANGUAGES.map((value) => ({ value, label: LANGUAGE_NAMES[value] }))}
        value={settings.language}
        onChange={(language) => {
          onChange({ language });
        }}
      />
      <div className="settings-field">
        <label htmlFor="settings-player-name">{t('settings.playerName')}</label>
        <input
          id="settings-player-name"
          value={settings.playerName}
          maxLength={MAX_NAME_LENGTH}
          onChange={(event) => {
            onChange({ playerName: event.target.value });
          }}
        />
        <p className="hint">{t('settings.playerName.hint')}</p>
      </div>
      <RangeField
        label={t('settings.interfaceScale')}
        {...INTERFACE_SCALE}
        value={settings.interfaceScale}
        format={(value) => t('settings.percent', { value: String(value) })}
        onCommit={(interfaceScale) => {
          onChange({ interfaceScale });
        }}
      />
      <CheckField
        label={t('settings.fullscreen')}
        checked={settings.fullscreen}
        onChange={(fullscreen) => {
          onChange({ fullscreen });
        }}
      />
      <CheckField
        label={t('settings.attention')}
        hint={t('settings.attention.hint')}
        checked={settings.attention}
        onChange={(attention) => {
          onChange({ attention });
        }}
      />
      <div className="settings-actions">
        <button type="button" onClick={() => void openData()}>
          {t('settings.openData')}
        </button>
        <ConfirmButton
          t={t}
          label={t('settings.reset')}
          question={t('settings.reset.question')}
          confirmLabel={t('settings.reset.confirm')}
          onConfirm={reset}
        />
      </div>
      {folderFailed && <p role="alert">{t('settings.openData.failed')}</p>}
    </>
  );
}

function MapSection({ t, settings, onChange }: SectionProps): ReactElement {
  return (
    <>
      <ChoiceField
        label={t('settings.tokenNames')}
        options={TOKEN_NAMES.map((value) => ({ value, label: t(`settings.tokenNames.${value}`) }))}
        value={settings.tokenNames}
        onChange={(tokenNames) => {
          onChange({ tokenNames });
        }}
      />
      <CheckField
        label={t('settings.tokenConditions')}
        checked={settings.tokenConditions}
        onChange={(tokenConditions) => {
          onChange({ tokenConditions });
        }}
      />
      <ChoiceField
        label={t('settings.distanceUnit')}
        hint={t('settings.distanceUnit.hint')}
        options={DISTANCE_UNITS.map((value) => ({
          value,
          label: t(`settings.distanceUnit.${value}`),
        }))}
        value={settings.distanceUnit}
        onChange={(distanceUnit) => {
          onChange({ distanceUnit });
        }}
      />
      <RangeField
        label={t('settings.zoomSpeed')}
        {...ZOOM_SPEED}
        value={settings.zoomSpeed}
        format={(value) => t('settings.percent', { value: String(value * PERCENT) })}
        onCommit={(zoomSpeed) => {
          onChange({ zoomSpeed });
        }}
      />
      <CheckField
        label={t('settings.followTurn')}
        checked={settings.followTurn}
        onChange={(followTurn) => {
          onChange({ followTurn });
        }}
      />
      <CheckField
        label={t('settings.economy')}
        hint={t('settings.economy.hint')}
        checked={settings.economy}
        onChange={(economy) => {
          onChange({ economy });
        }}
      />
    </>
  );
}

function ControlsSection({ t }: { readonly t: Translate }): ReactElement {
  return (
    <>
      {CONTROL_GROUPS.map(({ who, ids }) => (
        <section key={who}>
          <h3>{t(`settings.controls.${who}`)}</h3>
          <dl className="settings-controls">
            {ids.map((id) => (
              <div key={id}>
                <dt>{t(`settings.controls.${id}.keys`)}</dt>
                <dd>{t(`settings.controls.${id}.action`)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </>
  );
}
