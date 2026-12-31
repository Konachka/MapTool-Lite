import type { ReactElement } from 'react';
import { assetUrl } from '@shared/assets';
import type { Token } from '@shared/game/state';

type Look = Pick<Token, 'name' | 'imageId' | 'shape' | 'frameColor'>;

export const TokenPicture = ({ token }: { readonly token: Look }): ReactElement =>
  token.imageId ? (
    <img
      className="token-picture"
      data-shape={token.shape}
      style={{ borderColor: token.frameColor }}
      src={assetUrl({ kind: 'image', imageId: token.imageId })}
      alt=""
    />
  ) : (
    <span
      className="token-picture"
      data-shape={token.shape}
      style={{ borderColor: token.frameColor }}
    >
      {Array.from(token.name)[0] ?? '?'}
    </span>
  );
