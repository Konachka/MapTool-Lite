import type { Creature } from '@shared/game/state';

const PLAIN_LOOK = { imageId: null, shape: 'circle', frameColor: '#b3402f' } as const;

export const newCreature = (name: string): Creature => ({
  ...PLAIN_LOOK,
  id: crypto.randomUUID(),
  name,
  kind: '',
  size: 'medium',
  challenge: '',
  armorClass: 10,
  hitPoints: 10,
  hitDice: '',
  speed: '',
  abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
  attacks: [],
  notes: '',
});

/** "1/4" lies between 0 and 1; a creature without a challenge comes first. */
export const challengeValue = (challenge: string): number => {
  const [whole = '', part] = challenge.split('/');
  const value = Number(whole || Number.NaN) / Number(part ?? 1);
  return Number.isFinite(value) ? value : -1;
};
