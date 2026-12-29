import type { ReactElement } from 'react';
import type { Translate } from '../App';

interface FrameColorFieldProps {
  readonly t: Translate;
  readonly color: string;
  readonly onChange: (color: string) => void;
}

const FRAME_COLORS = [
  { color: '#d9a441', name: 'tokenImage.color.gold' },
  { color: '#c0392b', name: 'tokenImage.color.red' },
  { color: '#e07b2e', name: 'tokenImage.color.orange' },
  { color: '#4c9a52', name: 'tokenImage.color.green' },
  { color: '#3a7bc8', name: 'tokenImage.color.blue' },
  { color: '#8a56b8', name: 'tokenImage.color.purple' },
  { color: '#f2efe6', name: 'tokenImage.color.white' },
  { color: '#14100c', name: 'tokenImage.color.black' },
] as const;

export function FrameColorField({ t, color, onChange }: FrameColorFieldProps): ReactElement {
  const selected = color.toLowerCase();
  const custom = !FRAME_COLORS.some((preset) => preset.color === selected);

  return (
    <fieldset>
      <legend>{t('tokenImage.frameColor')}</legend>
      <div className="token-image-colors">
        {FRAME_COLORS.map((preset) => (
          <input
            key={preset.color}
            type="radio"
            name="token-image-color"
            aria-label={t(preset.name)}
            title={t(preset.name)}
            style={{ backgroundColor: preset.color }}
            checked={preset.color === selected}
            onChange={() => {
              onChange(preset.color);
            }}
          />
        ))}
      </div>
      <label className="token-image-custom" data-selected={custom}>
        <input
          type="color"
          value={selected}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
        {t('tokenImage.color.custom')}
      </label>
    </fieldset>
  );
}
