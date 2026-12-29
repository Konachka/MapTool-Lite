import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Translate } from '../App';
import type { OpenedPage } from './open-pdf';

interface PageCanvasProps {
  readonly t: Translate;
  readonly page: OpenedPage;
  /** Screen pixels per point. */
  readonly zoom: number;
}

/** Draws into a fresh canvas and swaps it in when ready, so zooming never flashes white. */
export function PageCanvas({ t, page, zoom }: PageCanvasProps): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = document.createElement('canvas');
    const job = page.render(canvas, zoom * window.devicePixelRatio);
    const show = async (): Promise<void> => {
      try {
        if (!(await job.done)) return;
        host.current?.replaceChildren(canvas);
        setFailed(false);
      } catch (error) {
        console.error('Drawing a PDF page failed', error);
        setFailed(true);
      }
    };
    void show();
    return job.cancel;
  }, [page, zoom]);

  return (
    <>
      <div ref={host} className="pdf-notes-canvas" data-testid="pdf-canvas" />
      {failed && (
        <p className="pdf-notes-page-error" role="alert">
          {t('pdf.pageFailed')}
        </p>
      )}
    </>
  );
}
