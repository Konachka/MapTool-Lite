export const diceRu = { 'dice.title': 'Кубики' } as const;

export const diceEn = { 'dice.title': 'Dice' } as const satisfies Record<
  keyof typeof diceRu,
  string
>;
