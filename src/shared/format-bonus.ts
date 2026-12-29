/** "+5", "+0" or "−1", with a real minus sign. */
export const formatBonus = (bonus: number): string => (bonus < 0 ? `−${-bonus}` : `+${bonus}`);
