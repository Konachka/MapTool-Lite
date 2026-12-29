import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { CreatureSchema } from '@shared/game/state';
import { LANGUAGES } from '@shared/locale';
import { readDamageParts } from '../../src/renderer/src/creatures/damage';
import {
  challengeValue,
  newCreature,
  parseRuleCreatures,
  toCreature,
} from '../../src/renderer/src/creatures/srd';
import { creatureTokens } from '../../src/renderer/src/table/new-token';
import { tavern } from './game-fixtures';

const FILE = join(import.meta.dirname, '../../src/renderer/src/creatures/srd-creatures.json');
const RULES = parseRuleCreatures(readFileSync(FILE, 'utf8'));

describe('creatures of the rules', () => {
  test.each(LANGUAGES)('all fit into a campaign in %s', (language) => {
    const creatures = RULES.map((rule) => toCreature(rule, language));
    const broken = creatures.filter((creature) => !CreatureSchema.safeParse(creature).success);
    expect(broken).toEqual([]);
    expect(new Set(creatures.map(({ name }) => name)).size).toBe(RULES.length);
  });

  test('every attack with dice can be rolled', () => {
    const texts = RULES.flatMap(({ attacks }) =>
      attacks.flatMap(({ damage }) => [damage.ru, damage.en]),
    );
    const unread = texts
      .flatMap(readDamageParts)
      .filter(({ formula, type }) => !formula && /\d[кd]\d/.test(type)); // Test-only: "2к6 яд" yes, "1 яд" no. https://regex101.com/?flavor=javascript&regex=%5Cd%5B%D0%BAd%5D%5Cd&testString=2%D0%BA6%0A1
    expect(unread).toEqual([]);
  });
});

test.each([
  {
    text: '1к8+3 колющий, 2к8 яд',
    parts: [
      { formula: '1к8+3', type: 'колющий' },
      { formula: '2к8', type: 'яд' },
    ],
  },
  { text: '2к6 + 5 рубящий', parts: [{ formula: '2к6+5', type: 'рубящий' }] },
  { text: '1 колющий', parts: [{ formula: undefined, type: '1 колющий' }] },
  { text: '', parts: [] },
])('reads the damage "$text"', ({ text, parts }) => {
  expect(readDamageParts(text)).toEqual(parts);
});

test.each([
  ['1/4', 0.25],
  ['0', 0],
  ['21', 21],
  ['', -1],
  ['сильный', -1],
])('challenge %s is worth %d', (challenge, value) => {
  expect(challengeValue(challenge)).toBe(value);
});

test('several creatures stand apart and are numbered on', () => {
  const state = tavern();
  const scene = state.scenes['tavern'];
  if (!scene) throw new Error('The fixture has a tavern');
  const wolf = { ...newCreature('Волк'), hitPoints: 11 };
  const [alone] = creatureTokens(state, scene, { x: 500, y: 500 }, wolf, {
    count: 1,
    hidden: false,
  });
  if (!alone) throw new Error('No token was made');
  expect(alone).toMatchObject({ name: 'Волк', hitPoints: { current: 11, max: 11 } });

  const after = { ...state, tokens: { ...state.tokens, [alone.id]: { ...alone, order: 9 } } };
  const pack = creatureTokens(after, scene, { x: 500, y: 500 }, wolf, { count: 5, hidden: true });
  expect(pack.map(({ name }) => name)).toEqual(['Волк 2', 'Волк 3', 'Волк 4', 'Волк 5', 'Волк 6']);
  expect(new Set(pack.map(({ x, y }) => `${x},${y}`)).size).toBe(5);
  expect(pack.every(({ hidden }) => hidden)).toBe(true);
});
