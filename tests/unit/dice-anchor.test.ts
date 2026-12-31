import { expect, test } from 'vitest';
import { worldToScreen, type Camera } from '@shared/camera';
import type { Point } from '@shared/geometry';
import { anchorDice } from '../../src/renderer/src/dice/map-anchor';

const viewport = { width: 1000, height: 800 };
const CELL = 100;

/** A map whose camera can be moved after the dice have been thrown. */
const movableMap = (camera: Camera) => {
  const map = { camera, viewport, toScreen: (p: Point) => worldToScreen(map.camera, viewport, p) };
  return map;
};

test('dice stay where they fell and change with the map', () => {
  const map = movableMap({ center: { x: 500, y: 500 }, scale: 0.6 });
  const place = anchorDice(map, CELL);
  expect(place()).toMatchObject({ x: 0, y: 0 });
  expect(place().zoom).toBeCloseTo(0.8);
  map.camera = { center: { x: 600, y: 450 }, scale: 1.2 };
  expect(place()).toMatchObject({ x: -120, y: 60 });
  expect(place().zoom).toBeCloseTo(1.6);
});

test('dice are thrown neither too small to read nor too large for the screen', () => {
  const zoomAt = (scale: number): number =>
    anchorDice(movableMap({ center: { x: 0, y: 0 }, scale }), CELL)().zoom;
  expect([0.01, 5].map(zoomAt)).toEqual([0.4, 1]);
});
