import { useIsGlass, useThemeVars } from '@/lib/glass';
import { meshImage } from '@/lib/mesh-image';
import { toHex, withAlpha } from '@/lib/resolve-theme-color';
import { useCurrentUser } from '@/lib/store';
import { useSavedWallpaper } from '@/lib/wallpaper';
import {
  DEFAULT_WALLPAPER,
  findPreset,
  type ColorPool,
  type WallpaperPreset,
} from '@/lib/wallpaper-presets';
import { BlurTargetView } from 'expo-blur';
import * as React from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';

/** Opacity of the pane of glass over the wallpaper (--glass-pane on the web). */
const PANE_OPACITY = 0.4;
const SATURATION = 1.6;
/** Extra saturation in what cards blur, like their backdrop-filter on the web build. */
const CARD_SATURATION = 1.5;
/** Pixels of the generated wallpaper, shaped roughly like a phone. */
const MESH_SIZE = { width: 48, height: 104 };

/** A preset as it looks on its own, for the swatches in Settings. */
export const PresetArt = React.memo(function PresetArt({ preset }: { preset: WallpaperPreset }) {
  const image = meshImage({ base: preset.base, pools: preset.pools, width: 32, height: 20 });
  return (
    <Image
      source={{ uri: image.uri }}
      resizeMode="stretch"
      fadeDuration={0}
      style={[StyleSheet.absoluteFill, styles.full, { backgroundColor: image.average }]}
    />
  );
});

/** A wash of the theme colours, for when a colour theme is chosen over a wallpaper. */
function themePools(vars: Record<string, string>): ColorPool[] {
  const pool = (
    key: string,
    opacity: number,
    [cx, cy, rx, ry]: [number, number, number, number]
  ): ColorPool => ({
    color: toHex(vars[key] ?? vars.primary),
    opacity,
    cx,
    cy,
    rx,
    ry,
    fade: 0.72,
  });
  return [
    pool('primary', 0.85, [12, 18, 45, 55]),
    pool('chart-1', 0.8, [88, 12, 50, 55]),
    pool('chart-3', 0.75, [72, 88, 55, 60]),
    pool('chart-2', 0.7, [18, 92, 45, 55]),
  ];
}

/** The wallpaper cards blur on Android (see components/ui/glass-card.tsx). Null outside a screen. */
export const GlassTargetContext = React.createContext<React.RefObject<View | null> | null>(null);

/** The wallpaper as seen through the glass (blurred, dimmed and tinted), filling its parent. */
export const GlassFill = React.memo(function GlassFill({
  saturation = SATURATION,
}: {
  saturation?: number;
}) {
  const user = useCurrentUser();
  const vars = useThemeVars();
  const saved = useSavedWallpaper(user);
  const choice = user?.wallpaperPreset ?? DEFAULT_WALLPAPER;
  const dim = (user?.wallpaperDim ?? 20) / 100;
  // The dim and the pane are both the page colour, so they make one layer.
  const tintOpacity = 1 - (1 - dim) * (1 - PANE_OPACITY);

  const mesh = React.useMemo(() => {
    const background = toHex(vars.background);
    const preset = findPreset(choice);
    return meshImage({
      ...MESH_SIZE,
      base: preset?.base ?? background,
      pools: preset?.pools ?? themePools(vars),
      saturation,
      tint: { color: background, opacity: tintOpacity },
    });
  }, [choice, vars, tintOpacity, saturation]);

  if (choice === 'custom' && saved) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.clip, { backgroundColor: toHex(vars.background) }]}>
        <Image
          source={{ uri: saved.backdrop }}
          resizeMode="cover"
          fadeDuration={0}
          style={styles.photo}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: withAlpha(vars.background, tintOpacity) },
          ]}
        />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: mesh.uri }}
      resizeMode="stretch"
      fadeDuration={0}
      style={[StyleSheet.absoluteFill, styles.full, { backgroundColor: mesh.average }]}
    />
  );
});

/**
 * The wallpaper at the size of the window. [left] and [top] place the window's
 * corner relative to the parent, so copies in different places line up as one
 * picture.
 */
export function GlassBackdrop({ left = 0, top = 0 }: { left?: number; top?: number }) {
  const { width, height } = useSafeAreaFrame();
  return (
    <View
      pointerEvents="none"
      aria-hidden
      style={{ position: 'absolute', left, top, width, height }}>
      <GlassFill />
    </View>
  );
}

/** The strip of wallpaper behind the status bar, above the screens. */
export function GlassStatusBar() {
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        height: insets.top,
        overflow: 'hidden',
      }}>
      <GlassBackdrop />
    </View>
  );
}

/**
 * Wraps a stack screen with its own copy of the backdrop, so screens stay opaque
 * to each other while one slides over another.
 */
export function GlassScreen({ children }: { children: React.ReactNode }) {
  const glass = useIsGlass();
  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  const target = React.useRef<View>(null);
  return (
    <View style={styles.fill}>
      {/* What cards blur: a richer copy of the wallpaper, hidden under the real one. */}
      {glass && Platform.OS === 'android' && (
        <BlurTargetView
          ref={target}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            top: -insets.top,
            width: frame.width,
            height: frame.height,
          }}>
          <GlassFill saturation={SATURATION * CARD_SATURATION} />
        </BlurTargetView>
      )}
      {/* Screens start below the status bar (see app/_layout.tsx). */}
      {glass &&
        (Platform.OS === 'web' ? (
          // The safe area frame isn't updated when a browser window resizes, which
          // left a bare strip under the wallpaper. Stretch with the screen instead.
          <View
            pointerEvents="none"
            aria-hidden
            style={[StyleSheet.absoluteFill, { top: -insets.top }]}>
            <GlassFill />
          </View>
        ) : (
          <GlassBackdrop top={-insets.top} />
        ))}
      <GlassTargetContext.Provider value={glass ? target : null}>
        <View style={styles.fill}>{children}</View>
      </GlassTargetContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  full: { width: '100%', height: '100%' },
  clip: { overflow: 'hidden' },
  // Oversized like the web's, so the blur has no visible edge.
  photo: { position: 'absolute', left: '-6%', top: '-6%', width: '112%', height: '112%' },
});
