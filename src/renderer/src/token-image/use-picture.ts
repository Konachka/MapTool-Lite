import { useEffect, useState } from 'react';
import {
  closePicture,
  openPicture,
  PictureError,
  type Picture,
  type PictureFailure,
} from './picture';

export type PictureState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly picture: Picture }
  | { readonly status: 'failed'; readonly reason: PictureFailure | 'failed' };

const LOADING: PictureState = { status: 'loading' };

export function usePicture(file: Blob): PictureState {
  const [opened, setOpened] = useState<{ readonly file: Blob; readonly state: PictureState }>();

  useEffect(() => {
    let disposed = false;
    let picture: Picture | undefined;
    const open = async (): Promise<void> => {
      try {
        const next = await openPicture(file);
        if (disposed) {
          closePicture(next);
          return;
        }
        picture = next;
        setOpened({ file, state: { status: 'ready', picture: next } });
      } catch (error) {
        if (disposed) return;
        console.warn('Token picture was not opened', error);
        const reason = error instanceof PictureError ? error.reason : 'failed';
        setOpened({ file, state: { status: 'failed', reason } });
      }
    };
    void open();
    return () => {
      disposed = true;
      if (picture) closePicture(picture);
    };
  }, [file]);

  return opened?.file === file ? opened.state : LOADING;
}
