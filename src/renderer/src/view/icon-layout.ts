export interface IconLayout {
  /** Side of an icon. */
  readonly size: number;
  /** From the middle of an icon to the middle of the next one. */
  readonly step: number;
  readonly perRow: number;
  /** Places in use, the one for "+N" included. */
  readonly places: number;
  /** How many icons "+N" stands for; 0 when everything fits. */
  readonly rest: number;
  readonly height: number;
}

const SIZE = { min: 14, max: 18 } as const;
const GAP = 1;
const ICONS_ACROSS = 3;
const MAX_ROWS = 2;
/** Icons may stick out of the token a little. */
const OVERHANG = 1.15;

/** Fits icons below a token of the given width. Everything is in pixels of the screen. */
export function layOutIcons(count: number, tokenWidth: number): IconLayout {
  const size = Math.min(SIZE.max, Math.max(SIZE.min, tokenWidth / ICONS_ACROSS));
  const step = size + GAP;
  const perRow = Math.max(1, Math.floor((tokenWidth * OVERHANG + GAP) / step));
  const places = Math.min(count, perRow * MAX_ROWS);
  const rest = places < count ? count - places + 1 : 0;
  return { size, step, perRow, places, rest, height: Math.ceil(places / perRow) * step };
}
