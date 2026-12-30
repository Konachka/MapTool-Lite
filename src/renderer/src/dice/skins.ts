import type { DiceSkin } from '@shared/rules/dice-skin';
import type { MessageKey } from '@shared/locale';
import { Color } from 'three';

const LIGHT_INK = '#fbf7ec';
const DARK_INK = '#191512';
/** Relative luminance with which light and dark ink contrast equally. */
const MIDDLE_LUMINANCE = 0.18;
const FIRST_ACCENT = '#f2d58a';

export interface SkinPreset {
  readonly name: MessageKey;
  readonly skin: DiceSkin;
}

export const SKIN_PRESETS: readonly SkinPreset[] = [
  {
    name: 'diceSkin.preset.dragon',
    skin: { pattern: 'scales', color: '#8e1b1b', accent: '#f08a3c', ink: '#ffe9b8' },
  },
  {
    name: 'diceSkin.preset.night',
    skin: { pattern: 'stars', color: '#1b2350', accent: '#cfe0ff', ink: '#ffffff' },
  },
  {
    name: 'diceSkin.preset.whiteMarble',
    skin: { pattern: 'marble', color: '#ebe7df', accent: '#7d8590', ink: '#26282d' },
  },
  {
    name: 'diceSkin.preset.malachite',
    skin: { pattern: 'marble', color: '#0f5b41', accent: '#6fd6a0', ink: '#fdf3cf' },
  },
  {
    name: 'diceSkin.preset.gold',
    skin: { pattern: 'metal', color: '#d6a33c', accent: '#fff0b8', ink: '#2b1a05' },
  },
  {
    name: 'diceSkin.preset.steel',
    skin: { pattern: 'metal', color: '#9aa5b1', accent: '#eef4fa', ink: '#14202c' },
  },
  {
    name: 'diceSkin.preset.mermaid',
    skin: { pattern: 'scales', color: '#12666f', accent: '#7fe3d2', ink: '#f4fffb' },
  },
  {
    name: 'diceSkin.preset.jester',
    skin: { pattern: 'stripes', color: '#5b2a86', accent: '#e0b040', ink: '#ffffff' },
  },
  {
    name: 'diceSkin.preset.bone',
    skin: { pattern: 'plain', color: '#e6d9b8', accent: '#b59a63', ink: '#5a1a12' },
  },
];

/** Light on dark colours and dark on light ones. */
export function contrastingInk(background: string): string {
  const { r, g, b } = new Color(background);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > MIDDLE_LUMINANCE ? DARK_INK : LIGHT_INK;
}

/** The dice a player has without a skin, as a skin to start changing. */
export const skinOfColor = (color: string): DiceSkin => ({
  pattern: 'plain',
  color,
  accent: FIRST_ACCENT,
  ink: contrastingInk(color),
});

export const isSameSkin = (left: DiceSkin, right: DiceSkin): boolean =>
  left.pattern === right.pattern &&
  left.color.toLowerCase() === right.color.toLowerCase() &&
  left.accent.toLowerCase() === right.accent.toLowerCase() &&
  left.ink.toLowerCase() === right.ink.toLowerCase();
