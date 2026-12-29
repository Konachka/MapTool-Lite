import { useCallback, useState, type CSSProperties, type ReactElement } from 'react';
import type { Point } from '@shared/geometry';
import type { Translate } from '../App';
import {
  canZoom,
  cropArea,
  initialCrop,
  panCrop,
  withZoomLevel,
  zoomCrop,
  zoomLevel,
  type CropArea,
} from './crop';
import { CropCanvas } from './CropCanvas';
import { CropStage } from './CropStage';
import { FrameColorField } from './FrameColorField';
import type { Picture } from './picture';

export type TokenShape = 'circle' | 'square';

export interface TokenChoice {
  readonly area: CropArea;
  readonly shape: TokenShape;
  readonly frameColor: string;
}

interface TokenImageEditorProps {
  readonly t: Translate;
  readonly picture: Picture;
  readonly initialShape: TokenShape;
  readonly initialFrameColor: string;
  readonly saving: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: (choice: TokenChoice) => void;
}

const SHAPES = ['circle', 'square'] as const;
const STAGE_SIZE = 320;
const PREVIEW_SIZES = [96, 40] as const;
const ZOOM_STEP = 0.01;

export function TokenImageEditor({
  t,
  picture,
  initialShape,
  initialFrameColor,
  saving,
  onCancel,
  onConfirm,
}: TokenImageEditorProps): ReactElement {
  const [crop, setCrop] = useState(() => initialCrop(picture));
  const [shape, setShape] = useState(initialShape);
  const [frameColor, setFrameColor] = useState(initialFrameColor);
  const area = cropArea(crop, picture);

  const pan = (delta: Point): void => {
    setCrop((current) => panCrop(current, picture, delta));
  };
  const zoom = useCallback(
    (factor: number, anchor: Point): void => {
      setCrop((current) => zoomCrop(current, picture, factor, anchor));
    },
    [picture],
  );

  const token = (size: number): ReactElement => {
    const style: CSSProperties = { width: size, height: size, borderColor: frameColor };
    return (
      <>
        <CropCanvas picture={picture} area={area} size={size} />
        <span className="token-image-frame" data-shape={shape} style={style} />
      </>
    );
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm({ area, shape, frameColor });
      }}
    >
      <div className="token-image-columns">
        <div className="token-image-framing">
          <CropStage label={t('tokenImage.stage')} onPan={pan} onZoom={zoom}>
            {token(STAGE_SIZE)}
          </CropStage>
          <label className="token-image-zoom">
            {t('tokenImage.zoom')}
            <input
              type="range"
              min={0}
              max={1}
              step={ZOOM_STEP}
              disabled={!canZoom(picture)}
              value={zoomLevel(crop, picture)}
              onChange={(event) => {
                const level = event.target.valueAsNumber;
                setCrop((current) => withZoomLevel(current, picture, level));
              }}
            />
          </label>
          <p className="token-image-hint">{t('tokenImage.hint')}</p>
        </div>

        <div className="token-image-options">
          <fieldset>
            <legend>{t('tokenImage.shape')}</legend>
            <div className="token-image-shapes">
              {SHAPES.map((option) => (
                <label key={option}>
                  <input
                    type="radio"
                    name="token-image-shape"
                    checked={option === shape}
                    onChange={() => {
                      setShape(option);
                    }}
                  />
                  {t(`tokenImage.${option}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <FrameColorField t={t} color={frameColor} onChange={setFrameColor} />
          <fieldset>
            <legend>{t('tokenImage.preview')}</legend>
            <div className="token-image-previews">
              {PREVIEW_SIZES.map((size) => (
                <div key={size} className="token-image-preview" data-shape={shape}>
                  {token(size)}
                </div>
              ))}
            </div>
          </fieldset>
        </div>
      </div>
      <div className="token-image-actions">
        <button type="button" onClick={onCancel}>
          {t('tokenImage.cancel')}
        </button>
        <button type="submit" className="token-image-confirm" disabled={saving}>
          {t('tokenImage.confirm')}
        </button>
      </div>
    </form>
  );
}
