export const tokenImageRu = { 'tokenImage.title': 'Картинка токена' } as const;

export const tokenImageEn = { 'tokenImage.title': 'Token picture' } as const satisfies Record<
  keyof typeof tokenImageRu,
  string
>;
