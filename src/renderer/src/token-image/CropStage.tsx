import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import type { Point } from '@shared/geometry';

interface CropStageProps {
  readonly label: string;
  readonly children: ReactNode;
  /** The distance is a fraction of the frame. */
  readonly onPan: (delta: Point) => void;
  readonly onZoom: (factor: number, anchor: Point) => void;
}

const LEFT_BUTTON = 0;
const WHEEL_SENSITIVITY = 0.0015;
/** Firefox-style line scrolling and some mice report lines rather than pixels. */
const PIXELS_PER_LINE = 33;
const KEY_STEP = 0.025;
const KEY_DELTAS: ReadonlyMap<string, Point> = new Map([
  ['ArrowLeft', { x: -KEY_STEP, y: 0 }],
  ['ArrowRight', { x: KEY_STEP, y: 0 }],
  ['ArrowUp', { x: 0, y: -KEY_STEP }],
  ['ArrowDown', { x: 0, y: KEY_STEP }],
]);

const pointInFrame = (
  element: Element,
  event: { readonly clientX: number; readonly clientY: number },
): Point => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: (event.clientX - left) / width, y: (event.clientY - top) / height };
};

export function CropStage({ label, children, onPan, onZoom }: CropStageProps): ReactElement {
  const stageRef = useRef<HTMLDivElement>(null);
  const lastPointRef = useRef<Point | undefined>(undefined);

  useEffect(() => {
    stageRef.current?.focus();
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    // React attaches wheel listeners as passive, which cannot prevent the page from zooming.
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const pixels =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? event.deltaY * PIXELS_PER_LINE
          : event.deltaY;
      onZoom(Math.exp(-pixels * WHEEL_SENSITIVITY), pointInFrame(stage, event));
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      stage.removeEventListener('wheel', onWheel);
    };
  }, [onZoom]);

  const startDrag = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== LEFT_BUTTON) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    lastPointRef.current = pointInFrame(event.currentTarget, event);
  };

  const continueDrag = (event: PointerEvent<HTMLDivElement>): void => {
    const last = lastPointRef.current;
    if (!last) return;
    const point = pointInFrame(event.currentTarget, event);
    lastPointRef.current = point;
    onPan({ x: point.x - last.x, y: point.y - last.y });
  };

  const endDrag = (): void => {
    lastPointRef.current = undefined;
  };

  const moveWithKeys = (event: KeyboardEvent<HTMLDivElement>): void => {
    const delta = KEY_DELTAS.get(event.key);
    if (!delta) return;
    event.preventDefault();
    onPan(delta);
  };

  return (
    <div
      ref={stageRef}
      className="token-image-stage"
      role="application"
      aria-label={label}
      tabIndex={0}
      onPointerDown={startDrag}
      onPointerMove={continueDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={moveWithKeys}
    >
      {children}
    </div>
  );
}
