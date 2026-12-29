import { useEffect, useState, type DragEvent, type ReactElement } from 'react';
import type { Point } from '@shared/geometry';
import { gridFromOutline } from '@shared/grid';
import type { Translate } from '../App';
import type { MapView } from '../view/map-view';
import { GridPanel } from './GridPanel';
import { MapCanvas, type Tool } from './MapCanvas';
import { MapLibrary } from './MapLibrary';
import { useMapLibrary } from './use-map-library';

interface TableScreenProps {
  readonly t: Translate;
  readonly onExit: () => void;
}

const ZOOM_STEP = 1.25;
const DEFAULT_OUTLINE_CELLS = 5;

export function TableScreen({ t, onExit }: TableScreenProps): ReactElement {
  const library = useMapLibrary();
  const { active } = library;
  const [view, setView] = useState<MapView>();
  const [tool, setTool] = useState<Tool>('pan');
  const [outlineCells, setOutlineCells] = useState(DEFAULT_OUTLINE_CELLS);

  const activeId = active?.id;
  useEffect(() => {
    // Keyed by id: a grid edit replaces the map object but must not reset the camera.
    if (view && active) view.showMap(active);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, activeId]);

  useEffect(() => {
    if (view && active) view.setGrid(active.grid);
  }, [view, active]);

  const applyOutline = (from: Point, to: Point): void => {
    if (!active) return;
    const grid = gridFromOutline(active.grid, from, to, outlineCells);
    if (!grid) return;
    void library.changeGrid(active.id, { ...grid, visible: true });
    setTool('pan');
  };

  const importDropped = (event: DragEvent): void => {
    event.preventDefault();
    const file = event.dataTransfer.files.item(0);
    if (file) void library.importWith(() => window.maptool.importMapFile(file));
  };

  return (
    <div
      className="table"
      onDragOver={(event) => {
        event.preventDefault();
      }}
      onDrop={importDropped}
    >
      <nav className="toolbar">
        <button type="button" onClick={onExit}>
          {t('table.back')}
        </button>
        <hr />
        <button
          type="button"
          aria-pressed={tool === 'pan'}
          onClick={() => {
            setTool('pan');
          }}
        >
          {t('tool.pan')}
        </button>
        <button type="button" disabled={!active} onClick={() => view?.zoom(ZOOM_STEP)}>
          {t('tool.zoomIn')}
        </button>
        <button type="button" disabled={!active} onClick={() => view?.zoom(1 / ZOOM_STEP)}>
          {t('tool.zoomOut')}
        </button>
        <button type="button" disabled={!active} onClick={() => view?.fit()}>
          {t('tool.fit')}
        </button>
      </nav>

      <div className="stage">
        <MapCanvas tool={active ? tool : 'pan'} onReady={setView} onOutline={applyOutline} />
        {!active && (
          <div className="stage-empty">
            <p>{t('table.empty.title')}</p>
            <p className="hint">{t('table.empty.hint')}</p>
          </div>
        )}
      </div>

      <aside className="panel">
        {library.error && <p role="alert">{t(library.error)}</p>}
        <MapLibrary
          t={t}
          maps={library.maps}
          activeId={activeId}
          importState={library.importState}
          onSelect={library.select}
          onImport={() => void library.importWith(window.maptool.pickAndImportMap)}
          onCancelImport={() => void window.maptool.cancelMapImport()}
        />
        {active && (
          <GridPanel
            key={active.id}
            t={t}
            grid={active.grid}
            outlining={tool === 'cell'}
            outlineCells={outlineCells}
            onOutlineCellsChange={setOutlineCells}
            onToggleOutlining={() => {
              setTool(tool === 'cell' ? 'pan' : 'cell');
            }}
            onChange={(grid) => void library.changeGrid(active.id, grid)}
          />
        )}
      </aside>
    </div>
  );
}
