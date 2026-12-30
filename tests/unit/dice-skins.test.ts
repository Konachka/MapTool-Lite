import { DICE_PATTERNS, DiceSkinSchema } from '@shared/rules/dice-skin';
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { applyView, FIELD_OF_VIEW, WHOLE_VIEW } from '../../src/renderer/src/dice/camera';
import {
  contrastingInk,
  isSameSkin,
  SKIN_PRESETS,
  skinOfColor,
} from '../../src/renderer/src/dice/skins';

describe('dice skins', () => {
  test.each(SKIN_PRESETS)('$name is a valid skin unlike the others', ({ skin }) => {
    expect(DiceSkinSchema.parse(skin)).toEqual(skin);
    expect(SKIN_PRESETS.filter((other) => isSameSkin(other.skin, skin))).toHaveLength(1);
  });

  test('the presets show every pattern', () => {
    expect(new Set(SKIN_PRESETS.map(({ skin }) => skin.pattern))).toEqual(new Set(DICE_PATTERNS));
  });

  test('a skin made from the colour of a player keeps that colour', () => {
    const skin = skinOfColor('#3A7BC8');
    expect(DiceSkinSchema.parse(skin)).toEqual(skin);
    expect(skin).toMatchObject({ pattern: 'plain', color: '#3A7BC8' });
  });

  test('numbers are dark on light dice and light on dark ones', () => {
    expect(contrastingInk('#ffffff')).toBe(contrastingInk('#d9a441'));
    expect(contrastingInk('#000000')).toBe(contrastingInk('#8e1b1b'));
    expect(contrastingInk('#ffffff')).not.toBe(contrastingInk('#000000'));
  });

  test('letter case does not make colours different', () => {
    const skin = skinOfColor('#aabbcc');
    expect(isSameSkin(skin, { ...skin, color: '#AABBCC' })).toBe(true);
    expect(isSameSkin(skin, { ...skin, pattern: 'metal' })).toBe(false);
  });
});

describe('the view of the dice', () => {
  const SIZE = { width: 1000, height: 600 };
  const POINT = new Vector3(4, -3, 1);

  /** CSS pixels from the centre of the canvas, y down. */
  function seenAt(view: typeof WHOLE_VIEW): { readonly x: number; readonly y: number } {
    const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 400);
    applyView(camera, view, SIZE);
    camera.updateMatrixWorld();
    const { x, y } = POINT.clone().project(camera);
    return { x: (x * SIZE.width) / 2, y: (-y * SIZE.height) / 2 };
  }

  test.each([
    { zoom: 2, x: 0, y: 0 },
    { zoom: 1, x: 120, y: -45 },
    { zoom: 0.4, x: -300, y: 80 },
    { zoom: 5, x: 700, y: 210 },
  ])('zoom $zoom around ($x, $y) scales and shifts the same picture', (view) => {
    const whole = seenAt(WHOLE_VIEW);
    const seen = seenAt(view);
    expect(seen.x).toBeCloseTo(whole.x * view.zoom + view.x, 3);
    expect(seen.y).toBeCloseTo(whole.y * view.zoom + view.y, 3);
  });
});
