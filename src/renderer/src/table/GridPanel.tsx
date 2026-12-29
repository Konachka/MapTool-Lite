import type { ReactElement } from 'react';
import { GRID_SIZE_LIMITS, type Grid } from '@shared/grid';
import type { Translate } from '../App';
import { NumberField } from './NumberField';

interface GridPanelProps {
  readonly t: Translate;
  readonly grid: Grid;
  readonly outlining: boolean;
  readonly outlineCells: number;
  readonly onOutlineCellsChange: (cells: number) => void;
  readonly onToggleOutlining: () => void;
  readonly onChange: (grid: Grid) => void;
}

const MAX_OUTLINE_CELLS = 100;
const FINE_STEP = 0.01;
const OPACITY_STEP = 0.05;

export function GridPanel({
  t,
  grid,
  outlining,
  outlineCells,
  onOutlineCellsChange,
  onToggleOutlining,
  onChange,
}: GridPanelProps): ReactElement {
  return (
    <section className="panel-section">
      <h2>{t('grid.title')}</h2>
      <label className="check">
        <input
          type="checkbox"
          checked={grid.visible}
          onChange={(event) => {
            onChange({ ...grid, visible: event.target.checked });
          }}
        />
        {t('grid.visible')}
      </label>

      <button type="button" aria-pressed={outlining} onClick={onToggleOutlining}>
        {t('tool.cell')}
      </button>
      {outlining && (
        <>
          <p className="hint">{t('grid.outline.hint')}</p>
          <NumberField
            label={t('grid.outline.cells')}
            value={outlineCells}
            min={1}
            max={MAX_OUTLINE_CELLS}
            onChange={(cells) => {
              onOutlineCellsChange(Math.round(cells));
            }}
          />
        </>
      )}

      <NumberField
        label={t('grid.size')}
        value={grid.size}
        {...GRID_SIZE_LIMITS}
        step={FINE_STEP}
        onChange={(size) => {
          onChange({ ...grid, size });
        }}
      />
      <NumberField
        label={t('grid.offsetX')}
        value={grid.offsetX}
        min={0}
        max={GRID_SIZE_LIMITS.max}
        step={FINE_STEP}
        onChange={(offsetX) => {
          onChange({ ...grid, offsetX });
        }}
      />
      <NumberField
        label={t('grid.offsetY')}
        value={grid.offsetY}
        min={0}
        max={GRID_SIZE_LIMITS.max}
        step={FINE_STEP}
        onChange={(offsetY) => {
          onChange({ ...grid, offsetY });
        }}
      />
      <label className="field">
        <span>{t('grid.color')}</span>
        <input
          type="color"
          value={grid.color}
          onChange={(event) => {
            onChange({ ...grid, color: event.target.value });
          }}
        />
      </label>
      <label className="field">
        <span>{t('grid.opacity')}</span>
        <input
          type="range"
          value={grid.opacity}
          min={0}
          max={1}
          step={OPACITY_STEP}
          onChange={(event) => {
            onChange({ ...grid, opacity: event.target.valueAsNumber });
          }}
        />
      </label>
    </section>
  );
}
