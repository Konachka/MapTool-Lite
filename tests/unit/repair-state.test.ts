import { expect, test } from 'vitest';
import { repairState } from '@shared/game/repair-state';
import type { GameState } from '@shared/game/state';
import { tavern } from './game-fixtures';

const fallback = { id: 'new-id', name: 'Без названия', activeSceneId: null, curtain: false };

test('a healthy campaign only takes the new id', () => {
  const state = tavern();
  const [campaign] = Object.values(state.campaign);
  expect(repairState(state, fallback)).toEqual({
    ...state,
    campaign: { campaign: { ...campaign, id: 'new-id' } },
  });
});

test('drops what refers to nothing', () => {
  const state = tavern();
  const hero = state.tokens['hero'];
  const { tavern: scene } = state.scenes;
  if (!hero || !scene) throw new Error('The test tavern is empty');
  const broken: GameState = {
    ...state,
    campaign: {},
    scenes: { tavern: scene },
    players: {},
    characters: {},
    tokens: { hero, wrongKey: hero, lost: { ...hero, id: 'lost', sceneId: 'nowhere' } },
  };
  const repaired = repairState(broken, fallback);
  expect(repaired.campaign).toEqual({ campaign: { ...fallback, activeSceneId: 'tavern' } });
  expect(repaired.tokens).toEqual({ hero: { ...hero, ownerId: null, characterId: null } });
});
