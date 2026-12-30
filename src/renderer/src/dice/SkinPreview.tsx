import { useEffect, useRef, type ReactElement } from 'react';
import type { DiceSkin } from '@shared/rules/dice-skin';
import { DiceScene } from './dice-scene';
import { previewPlan } from './preview-plan';

/** Brings the two dice, small on the whole table, up to the size of the preview. */
const VIEW = { zoom: 3.6, x: 0, y: 0 } as const;

function openScene(canvas: HTMLCanvasElement): DiceScene | undefined {
  try {
    return new DiceScene(canvas);
  } catch {
    // Without WebGL the tiles still show what the dice will look like.
    return undefined;
  }
}

interface SkinPreviewProps {
  readonly label: string;
  readonly skin: DiceSkin | null;
  readonly playerColor: string;
}

export function SkinPreview({ label, skin, playerColor }: SkinPreviewProps): ReactElement {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<DiceScene | undefined>(undefined);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    // A canvas whose context was given up cannot get another one, so every mount brings its own.
    const canvas = document.createElement('canvas');
    const scene = openScene(canvas);
    if (!scene) return undefined;
    host.append(canvas);
    scene.setView(VIEW);
    const observer = new ResizeObserver(() => {
      scene.resize(host.clientWidth, host.clientHeight, devicePixelRatio);
    });
    observer.observe(host);
    sceneRef.current = scene;
    return () => {
      sceneRef.current = undefined;
      observer.disconnect();
      scene.destroy();
      canvas.remove();
    };
  }, []);

  useEffect(() => {
    // Dragging in the colour picker reports more changes than there are frames.
    const request = requestAnimationFrame(() => {
      const scene = sceneRef.current;
      scene?.show(previewPlan(), playerColor, skin);
      scene?.drawResult();
    });
    return () => {
      cancelAnimationFrame(request);
    };
  }, [skin, playerColor]);

  return <div ref={hostRef} className="dice-skins-preview" role="img" aria-label={label} />;
}
