import { expect, test } from 'vitest';
import { TileCache } from '../../src/renderer/src/view/tile-cache';

const entry = (name: string): { name: string; bytes: number } => ({ name, bytes: 10 });

test('evicts the least recently used tile and spares those on screen', () => {
  const released: string[] = [];
  const cache = new TileCache<{ name: string; bytes: number }>(20, ({ name }) => {
    released.push(name);
  });
  ['a', 'b', 'c', 'd'].forEach((name) => {
    cache.add(name, entry(name));
  });
  cache.use('b');
  cache.trim(new Set(['a']));
  expect(released).toEqual(['c', 'd']);
  expect(cache.bytes).toBe(20);
});

test('re-adding a tile releases the old one and counts it once', () => {
  const released: string[] = [];
  const cache = new TileCache<{ name: string; bytes: number }>(100, ({ name }) => {
    released.push(name);
  });
  cache.add('a', entry('old'));
  cache.add('a', entry('new'));
  expect(released).toEqual(['old']);
  expect(cache.bytes).toBe(10);
  cache.clear();
  expect(cache.bytes).toBe(0);
});
