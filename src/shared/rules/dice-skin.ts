import { z } from 'zod';

export const DICE_PATTERNS = ['plain', 'marble', 'stars', 'stripes', 'scales', 'metal'] as const;
export type DicePattern = (typeof DICE_PATTERNS)[number];

// "#d9a441" matches; "red" and "#fff" do not.
// https://regex101.com/?flavor=javascript&regex=%5E%23%5B%5Cda-f%5D%7B6%7D%24&flags=im&testString=%23d9a441%0Ared%0A%23fff
const Color = z.string().regex(/^#[\da-f]{6}$/i);

/** How the dice of one person look; travels with a roll, so everybody sees the same dice. */
export const DiceSkinSchema = z.object({
  pattern: z.enum(DICE_PATTERNS),
  color: Color,
  /** Of the pattern; a plain die has none and ignores it. */
  accent: Color,
  /** Of the numbers. */
  ink: Color,
});

export type DiceSkin = Readonly<z.infer<typeof DiceSkinSchema>>;
