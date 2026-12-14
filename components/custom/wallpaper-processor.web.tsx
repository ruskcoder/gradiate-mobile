import { PROCESS_WALLPAPER_JS, type SavedWallpaper } from '@/lib/wallpaper';
import * as React from 'react';
import type { WallpaperProcessorProps } from './wallpaper-processor';

/** Web: already in a browser, so the processing code runs in the page itself. */
export function WallpaperProcessor({ base64, onDone, onError }: WallpaperProcessorProps) {
  const done = React.useEffectEvent(onDone);
  const fail = React.useEffectEvent(onError);

  React.useEffect(() => {
    let alive = true;
    const run = new Function('src', `${PROCESS_WALLPAPER_JS}; return processWallpaper(src);`);
    (run(`data:image/jpeg;base64,${base64}`) as Promise<SavedWallpaper>).then(
      (wallpaper) => {
        if (alive) done(wallpaper);
      },
      (error: Error) => {
        if (alive) fail(error.message);
      }
    );
    return () => {
      alive = false;
    };
  }, [base64]);

  return null;
}
