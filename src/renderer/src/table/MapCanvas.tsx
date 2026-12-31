import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { GameClient } from '../game/game-client';
import { MapView, type SceneModel, type ViewStats } from '../view/map-view';
import { TableInput, type InputContext } from './table-input';

interface MapCanvasProps {
  readonly client: GameClient;
  readonly model: SceneModel | undefined;
  readonly input: InputContext;
  /** Must keep its identity between renders, like `onReady`. */
  readonly onLoad: (sceneId: string | undefined) => void;
  readonly onReady: (view: MapView | undefined) => void;
}

const MEGABYTE = 1024 ** 2;
const MISSED_COLOR = '#d9a441';

/** Published as attributes for the automated tests, which cannot look inside the canvas. */
const publish = (host: HTMLElement, stats: ViewStats): void => {
  Object.assign(host.dataset, {
    level: String(stats.level),
    pending: String(stats.pending),
    cacheMb: String(Math.round(stats.cacheBytes / MEGABYTE)),
    scale: String(stats.scale),
    centerX: String(stats.center.x),
    centerY: String(stats.center.y),
  });
};

export function MapCanvas({ client, model, input, onLoad, onReady }: MapCanvasProps): ReactElement {
  const hostRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<TableInput>(undefined);
  const [view, setView] = useState<MapView>();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let created: MapView | undefined;
    let disposed = false;
    const open = async (): Promise<void> => {
      const next = await MapView.create(host, {
        onDraw: (stats) => {
          publish(host, stats);
        },
        onLoad,
      });
      if (disposed) {
        next.destroy();
        return;
      }
      created = next;
      inputRef.current = new TableInput(host, next, client);
      setView(next);
      onReady(next);
    };
    void open();
    const unsubscribe = [
      client.on('drag', (tokens) => {
        tokens.forEach(({ id, x, y }) => created?.holdToken(id, { x, y }, false));
      }),
      client.on('pointer', ({ name, color, point }) => {
        created?.addPointer(name, color || MISSED_COLOR, point);
      }),
    ];
    return () => {
      disposed = true;
      unsubscribe.forEach((stop) => {
        stop();
      });
      inputRef.current?.destroy();
      inputRef.current = undefined;
      created?.destroy();
      setView(undefined);
      onReady(undefined);
    };
  }, [client, onLoad, onReady]);

  useEffect(() => {
    view?.show(model);
  }, [view, model]);

  useEffect(() => {
    view?.select(input.selection);
  }, [view, model, input.selection]);

  useEffect(() => {
    inputRef.current?.setContext(input);
  }, [view, input]);

  useEffect(
    () => () => {
      inputRef.current?.cancel();
      view?.setSketch(undefined);
    },
    [view, input.tool],
  );

  return (
    <div ref={hostRef} className="map-canvas" data-tool={input.tool} data-testid="map-canvas" />
  );
}
