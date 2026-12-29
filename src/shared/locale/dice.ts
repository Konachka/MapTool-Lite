export const diceRu = {
  'dice.title': 'Кубики',
  'dice.dieHint': 'Щелчок добавляет кубик к броску, двойной щелчок сразу бросает один',
  'dice.formula': 'Что бросить',
  'dice.formulaExample': 'Например: 2к6+3',
  'dice.clear': 'Стереть',
  'dice.roll': 'Бросить',
  'dice.mode': 'Преимущество или помеха',
  'dice.hidden': 'Скрытый бросок',
  'dice.animation': 'Показывать 3D-кубики',
} as const;

export const diceEn = {
  'dice.title': 'Dice',
  'dice.dieHint': 'A click adds the die to the roll, a double click rolls one at once',
  'dice.formula': 'What to roll',
  'dice.formulaExample': 'For example: 2d6+3',
  'dice.clear': 'Clear',
  'dice.roll': 'Roll',
  'dice.mode': 'Advantage or disadvantage',
  'dice.hidden': 'Hidden roll',
  'dice.animation': 'Show 3D dice',
} as const satisfies Record<keyof typeof diceRu, string>;
