import { PROCESS_WALLPAPER_JS, type SavedWallpaper } from '@/lib/wallpaper';
import * as React from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

export interface WallpaperProcessorProps {
  /** The picked image as base64. */
  base64: string;
  onDone: (wallpaper: SavedWallpaper) => void;
  onError: (message: string) => void;
}

const TIMEOUT_MS = 20000;
const FAILED = "Couldn't process that image.";

/** Turns a picked image into a wallpaper, in a WebView too small to see. */
export function WallpaperProcessor({ base64, onDone, onError }: WallpaperProcessorProps) {
  const fail = React.useEffectEvent(() => onError(FAILED));
  React.useEffect(() => {
    const timer = setTimeout(() => fail(), TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  // Memoized: a new `html` would reload the WebView and start over.
  const source = React.useMemo(
    () => ({
      // Browsers detect the real format from the bytes, so the type is nominal.
      html: `<!DOCTYPE html><html><body><script>${PROCESS_WALLPAPER_JS}
        var send = function (message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); };
        processWallpaper("data:image/jpeg;base64,${base64.replace(/[^A-Za-z0-9+/=]/g, '')}").then(
          function (wallpaper) { send({ wallpaper: wallpaper }); },
          function (error) { send({ error: error.message }); }
        );
      </script></body></html>`,
    }),
    [base64]
  );

  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}>
      <WebView
        originWhitelist={['*']}
        source={source}
        onMessage={(event) => {
          const message = JSON.parse(event.nativeEvent.data);
          if (message.wallpaper) onDone(message.wallpaper);
          else onError(message.error ?? FAILED);
        }}
        onError={() => onError(FAILED)}
      />
    </View>
  );
}
