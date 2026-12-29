import { useEffect, useRef, useState, type PointerEvent, type ReactElement } from 'react';
import type { Point } from '@shared/geometry';
import { MapView, type ViewStats } from '../view/map-view';

export type Tool = 'pan' | 'cell';

interface MapCanvasProps {
  readonly tool: Tool;
  readonly onReady: (view: MapView | undefined) => void;
  readonly onOutline: (from: Point, to: Point) => void;
}

interface Drag {
  readonly kind: Tool;
  readonly start: Point;
  readonly last: Point;
}

const MouseButton = { Left: 0, Middle: 1 } as const;
const WHEEL_SENSITIVITY = 0.0015;
/** Firefox-style line scrolling and some mice report lines rather than pixels. */
const PIXELS_PER_LINE = 33;
const MEGABYTE = 1024 ** 2;

const localPoint = (element: Element, event: { clientX: number; clientY: number }): Point => {
  const { left, top } = element.getBoundingClientRect();
  return { x: event.clientX - left, y: event.clientY - top };
};

export function MapCanvas({ tool, onReady, onOutline }: MapCanvasProps): ReactElement {
  const hostRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<MapView>();
  const dragRef = useRef<Drag | undefined>(undefined);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let created: MapView | undefined;
    let disposed = false;
    // Published as attributes for the automated tests, which cannot look inside the canvas.
    const publish = (stats: ViewStats): void => {
      host.dataset['level'] = String(stats.level);
      host.dataset['pending'] = String(stats.pending);
      host.dataset['cacheMb'] = String(Math.round(stats.cacheBytes / MEGABYTE));
      host.dataset['scale'] = String(stats.scale);
    };
    const open = async (): Promise<void> => {
      const next = await MapView.create(host, publish);
      if (disposed) {
        next.destroy();
        return;
      }
      created = next;
      setView(next);
      onReady(next);
    };
    void open();
    return () => {
      disposed = true;
      created?.destroy();
      onReady(undefined);
    };
  }, [onReady]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !view) return undefined;
    // React attaches wheel listeners as passive, which cannot prevent the page from zooming.
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const pixels =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? event.deltaY * PIXELS_PER_LINE
          : event.deltaY;
      view.zoom(Math.exp(-pixels * WHEEL_SENSITIVITY), localPoint(host, event));
    };
    host.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      host.removeEventListener('wheel', onWheel);
    };
  }, [view]);

  const startDrag = (event: PointerEvent<HTMLDivElement>): void => {
    const middle = event.button === MouseButton.Middle;
    if (!middle && event.button !== MouseButton.Left) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = localPoint(event.currentTarget, event);
    dragRef.current = { kind: middle ? 'pan' : tool, start: point, last: point };
  };

  const continueDrag = (event: PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag || !view) return;
    const point = localPoint(event.currentTarget, event);
    dragRef.current = { ...drag, last: point };
    if (drag.kind === 'pan') {
      view.pan({ x: point.x - drag.last.x, y: point.y - drag.last.y });
    } else {
      view.setOutline({ from: view.toWorld(drag.start), to: view.toWorld(point) });
    }
  };

  const endDrag = (completed: boolean): void => {
    const drag = dragRef.current;
    dragRef.current = undefined;
    if (!drag || !view || drag.kind !== 'cell') return;
    view.setOutline(undefined);
    if (completed) onOutline(view.toWorld(drag.start), view.toWorld(drag.last));
  };

  return (
    <div
      ref={hostRef}
      className="map-canvas"
      data-tool={tool}
      data-testid="map-canvas"
      onPointerDown={startDrag}
      onPointerMove={continueDrag}
      onPointerUp={() => {
        endDrag(true);
      }}
      onPointerCancel={() => {
        endDrag(false);
      }}
    />
  );
}
