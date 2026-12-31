import type { ReactElement } from 'react';
import type { Condition } from '@shared/rules/conditions';
import { CONDITION_ICONS, ICON_EDGE, ICON_GRID, ICON_INK } from './condition-icons';
import './condition-icon.css';

interface ConditionIconProps {
  readonly condition: Condition;
  /** In CSS pixels. */
  readonly size?: number;
}

const DEFAULT_SIZE = 18;

/** The same icon as below the tokens; decorative, so the name has to stand next to it. */
export function ConditionIcon({
  condition,
  size = DEFAULT_SIZE,
}: ConditionIconProps): ReactElement {
  const { background, layers } = CONDITION_ICONS[condition];
  const center = ICON_GRID / 2;
  return (
    <svg
      className="condition-icon"
      viewBox={`0 0 ${ICON_GRID} ${ICON_GRID}`}
      width={size}
      height={size}
      aria-hidden="true"
    >
      <circle
        cx={center}
        cy={center}
        r={ICON_EDGE.radius}
        fill={background}
        stroke={ICON_EDGE.color}
        strokeWidth={ICON_EDGE.width}
      />
      {layers.map(({ path, width, isGap }, index) => {
        const color = isGap ? background : ICON_INK;
        return (
          <path
            key={index}
            d={path}
            fill={width ? 'none' : color}
            stroke={width ? color : 'none'}
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
}
