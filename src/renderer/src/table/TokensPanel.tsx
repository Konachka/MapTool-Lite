import type { ReactElement } from 'react';
import type { GameState, Scene, Token } from '@shared/game/state';
import type { Translate } from '../App';
import { sceneTokens } from './table-model';
import { TokenPicture } from './TokenPicture';

interface TokensPanelProps {
  readonly t: Translate;
  readonly state: GameState;
  readonly scene: Scene | undefined;
  readonly selection: ReadonlySet<string>;
  readonly isMaster: boolean;
  readonly onOpenLibrary: () => void;
  readonly onAddWithImage: () => void;
  readonly onAddPlain: () => void;
  /** Places another one with the look of a token met before. */
  readonly onReuse: (token: Token) => void;
  readonly onFind: (token: Token) => void;
}

const REUSABLE = 24;

export function TokensPanel({
  t,
  state,
  scene,
  selection,
  isMaster,
  onOpenLibrary,
  onAddWithImage,
  onAddPlain,
  onReuse,
  onFind,
}: TokensPanelProps): ReactElement {
  const tokens = scene ? sceneTokens(state, scene).toReversed() : [];
  const reusable = [
    ...new Map(
      Object.values(state.tokens)
        .filter(({ imageId }) => imageId !== null)
        .sort((a, b) => b.order - a.order)
        .map((token) => [token.imageId, token]),
    ).values(),
  ].slice(0, REUSABLE);

  return (
    <section className="panel-section">
      {isMaster && (
        <>
          <button type="button" className="primary" onClick={onOpenLibrary}>
            {t('creatures.open')}
          </button>
          <button type="button" disabled={!scene} onClick={onAddWithImage}>
            {t('tokens.add')}
          </button>
          <button type="button" disabled={!scene} onClick={onAddPlain}>
            {t('tokens.addPlain')}
          </button>
          {!scene && <p className="hint">{t('tokens.needMap')}</p>}
          {Boolean(reusable.length) && (
            <>
              <h3>{t('tokens.reuse')}</h3>
              <div className="token-shelf">
                {reusable.map((token) => (
                  <button
                    key={token.id}
                    type="button"
                    className="quiet"
                    title={t('tokens.reuseOne', { name: token.name })}
                    aria-label={t('tokens.reuseOne', { name: token.name })}
                    disabled={!scene}
                    onClick={() => {
                      onReuse(token);
                    }}
                  >
                    <TokenPicture token={token} />
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
      <h3>{t('tokens.onMap')}</h3>
      {!tokens.length && <p className="hint">{t('tokens.none')}</p>}
      <ul className="item-list">
        {tokens.map((token) => (
          <li key={token.id}>
            <button
              type="button"
              className="item"
              aria-pressed={selection.has(token.id)}
              onClick={() => {
                onFind(token);
              }}
            >
              <TokenPicture token={token} />
              <span className="item-name">{token.name || t('tokens.unnamed')}</span>
              <span className="hint">{token.hidden ? t('tokens.hidden') : ''}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
