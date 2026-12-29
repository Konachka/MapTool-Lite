import { z } from 'zod';
import { CreatureSchema, type Creature } from '@shared/game/state';
import type { Language } from '@shared/locale';

const Localized = z.object({ ru: z.string(), en: z.string() });

const RuleCreatureSchema = CreatureSchema.pick({
  id: true,
  size: true,
  challenge: true,
  armorClass: true,
  hitPoints: true,
  hitDice: true,
  abilities: true,
  notes: true,
}).extend({
  name: Localized,
  kind: Localized,
  speed: Localized,
  attacks: z.array(z.object({ name: Localized, bonus: z.int(), damage: Localized })),
});
export type RuleCreature = Readonly<z.infer<typeof RuleCreatureSchema>>;

export const PLAIN_LOOK = { imageId: null, shape: 'circle', frameColor: '#b3402f' } as const;

export const parseRuleCreatures = (json: string): readonly RuleCreature[] =>
  z.array(RuleCreatureSchema).parse(JSON.parse(json));

/** Half a megabyte of monsters, read only when the library is opened. */
export async function loadRuleCreatures(): Promise<readonly RuleCreature[]> {
  const { default: json } = await import('./srd-creatures.json?raw');
  return parseRuleCreatures(json);
}

export const toCreature = (rule: RuleCreature, language: Language): Creature => ({
  ...rule,
  ...PLAIN_LOOK,
  name: rule.name[language],
  kind: rule.kind[language],
  speed: rule.speed[language],
  attacks: rule.attacks.map(({ name, bonus, damage }) => ({
    name: name[language],
    bonus,
    damage: damage[language],
  })),
});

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
