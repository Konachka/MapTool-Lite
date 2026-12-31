import { useEffect, useLayoutEffect, useRef, type ReactElement } from 'react';
import { formatDistance } from '@shared/distance';
import type { Area } from '@shared/game/state';
import type { Point } from '@shared/geometry';
import type { Settings } from '@shared/settings';
import type { Translate } from '../App';

interface AreaMenuProps {
  readonly t: Translate;
  readonly unit: Settings['distanceUnit'];
  readonly area: Area;
  readonly at: Point;
  /** Undefined for players, who have nothing to do with a group of tokens. */
  readonly onSelectInside: (() => void) | undefined;
  readonly onRemove: () => void;
  readonly onClose: () => void;
}

/** What the right mouse button offers on the area of a spell. */
export function AreaMenu({
  t,
  unit,
  area,
  at,
  onSelectInside,
  onRemove,
  onClose,
}: AreaMenuProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.min(at.x, window.innerWidth - width)}px`;
    menu.style.top = `${Math.min(at.y, window.innerHeight - height)}px`;
    menu.focus();
  }, [at]);
  useEffect(() => {
    const closeOutside = (event: PointerEvent): void => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) onClose();
    };
    window.addEventListener('pointerdown', closeOutside, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', closeOutside, { capture: true });
    };
  }, [onClose]);
  const run = (action: () => void) => () => {
    action();
    onClose();
  };
  return (
    <div
      ref={ref}
      className="token-menu area-menu"
      role="dialog"
      aria-label={t(`area.${area.shape}`)}
      tabIndex={-1}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose();
      }}
    >
      <strong className="token-menu-title">
        {t(`area.${area.shape}`)}, {formatDistance(area.length, unit, t)}
      </strong>
      {onSelectInside && (
        <button type="button" onClick={run(onSelectInside)}>
          {t('area.selectInside')}
        </button>
      )}
      <button type="button" className="danger-text" onClick={run(onRemove)}>
        {t('area.remove')}
      </button>
    </div>
  );
}
