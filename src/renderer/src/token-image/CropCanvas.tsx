import { useLayoutEffect, useRef, type ReactElement } from 'react';
import type { CropArea } from './crop';
import { drawArea, type Picture } from './picture';

interface CropCanvasProps {
  readonly picture: Picture;
  readonly area: CropArea;
  readonly size: number;
}

export function CropCanvas({ picture, area, size }: CropCanvasProps): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pixels = Math.round(size * window.devicePixelRatio);
  const { left, top, side } = area;

  useLayoutEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    if (context) drawArea(context, picture, { left, top, side }, pixels);
  }, [picture, left, top, side, pixels]);

  return (
    <canvas ref={canvasRef} width={pixels} height={pixels} style={{ width: size, height: size }} />
  );
}
