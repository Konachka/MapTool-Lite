import './skin-picker.css';
import type { ReactElement } from 'react';
import { DICE_PATTERNS, type DiceSkin } from '@shared/rules/dice-skin';
import type { Translate } from '../App';
import { SkinPreview } from './SkinPreview';
import { SkinTile } from './SkinTile';
import { isSameSkin, SKIN_PRESETS, skinOfColor } from './skins';

const COLOR_FIELDS = ['color', 'accent', 'ink'] as const;

interface SkinPickerProps {
  readonly t: Translate;
  /** Null: plain dice in the colour of the player. */
  readonly value: DiceSkin | null;
  readonly playerColor: string;
  readonly onChange: (skin: DiceSkin | null) => void;
}

export function SkinPicker({ t, value, playerColor, onChange }: SkinPickerProps): ReactElement {
  const edited = value ?? skinOfColor(playerColor);
  return (
    <div className="dice-skins">
      <div className="dice-skins-grid" role="group" aria-label={t('diceSkin.presets')}>
        <SkinTile
          name={t('diceSkin.preset.player')}
          skin={null}
          playerColor={playerColor}
          selected={!value}
          onSelect={() => {
            onChange(null);
          }}
        />
        {SKIN_PRESETS.map(({ name, skin }) => (
          <SkinTile
            key={name}
            name={t(name)}
            skin={skin}
            playerColor={playerColor}
            selected={value !== null && isSameSkin(value, skin)}
            onSelect={() => {
              onChange(skin);
            }}
          />
        ))}
      </div>
      <div className="dice-skins-custom">
        <div className="dice-skins-fields">
          <label>
            {t('diceSkin.pattern')}
            <select
              value={edited.pattern}
              onChange={(event) => {
                const pattern = DICE_PATTERNS.find((name) => name === event.target.value);
                if (pattern) onChange({ ...edited, pattern });
              }}
            >
              {DICE_PATTERNS.map((pattern) => (
                <option key={pattern} value={pattern}>
                  {t(`diceSkin.pattern.${pattern}`)}
                </option>
              ))}
            </select>
          </label>
          {COLOR_FIELDS.map((field) => (
            <label key={field}>
              {t(`diceSkin.${field}`)}
              <input
                type="color"
                value={edited[field].toLowerCase()}
                disabled={field === 'accent' && edited.pattern === 'plain'}
                onChange={(event) => {
                  onChange({ ...edited, [field]: event.target.value });
                }}
              />
            </label>
          ))}
        </div>
        <SkinPreview label={t('diceSkin.preview')} skin={value} playerColor={playerColor} />
      </div>
    </div>
  );
}
