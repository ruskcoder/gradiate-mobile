/**
 * Built-in wallpapers for the glass ("Blur") interface, matching gradexis-web's
 * lib/wallpaper-presets.ts. Each is a mesh of soft radial gradients over a base
 * colour; components/custom/glass-backdrop.tsx draws them.
 */

/** A soft ellipse of colour. Positions and radii are percentages of the canvas. */
export interface ColorPool {
  color: string;
  opacity: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Where the colour has faded out, as a fraction of the radius. */
  fade: number;
}

export interface WallpaperPreset {
  id: string;
  name: string;
  base: string;
  /** Topmost first, like a CSS background list. */
  pools: ColorPool[];
  /** Key colour the glass colour theme is built from (lib/wallpaper-theme.ts). */
  seed: string;
}

const preset = (
  id: string,
  name: string,
  [base, a, b, c, d]: [string, string, string, string, string],
  seed: string
): WallpaperPreset => ({
  id,
  name,
  base,
  pools: [
    { color: a, opacity: 1, cx: 15, cy: 20, rx: 55, ry: 60, fade: 0.7 },
    { color: b, opacity: 1, cx: 85, cy: 15, rx: 50, ry: 60, fade: 0.7 },
    { color: c, opacity: 1, cx: 75, cy: 85, rx: 60, ry: 65, fade: 0.7 },
    { color: d, opacity: 1, cx: 15, cy: 90, rx: 50, ry: 55, fade: 0.7 },
  ],
  seed,
});

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  preset('ocean', 'Ocean', ['#0b3d6b', '#1fa2c9', '#0e6ba8', '#38d1c6', '#062645'], '#1fa2c9'),
  preset('lagoon', 'Lagoon', ['#5fc3c7', '#b8f0e6', '#3aa1c4', '#7be0c3', '#2c7fa8'], '#3fc1b5'),
  preset('sunset', 'Sunset', ['#f06b4f', '#ffb36b', '#e8436b', '#7b3fa0', '#ff8a5c'], '#ff7a50'),
  preset('aurora', 'Aurora', ['#0a1630', '#1de9b6', '#3a7bd5', '#7c4dff', '#00a88f'], '#1de9b6'),
  preset('forest', 'Forest', ['#1f3d2b', '#4c8a54', '#a3c47a', '#2e6b4f', '#0f2a1d'], '#6fae5a'),
  preset('lavender', 'Lavender', ['#8a7be0', '#f2a7c3', '#b4a6f5', '#4a37a8', '#d39ae0'], '#a08cf0'),
  preset('dune', 'Dune', ['#e2b98f', '#f8e3c5', '#d9976b', '#b8705a', '#f3d2b3'], '#e0904f'),
  preset('blossom', 'Blossom', ['#f4b6c2', '#ffe3e9', '#f08aa5', '#c86b98', '#ffd3c4'], '#f08aa5'),
  preset('midnight', 'Midnight', ['#0b0f1f', '#1e2f6e', '#3b2a6b', '#0f4c75', '#151a35'], '#6a7cff'),
  preset('graphite', 'Graphite', ['#2b2f36', '#4a5260', '#7a8291', '#1c1f24', '#3a404a'], '#9aa3b2'),
];

export const DEFAULT_WALLPAPER = 'ocean';

export const findPreset = (id: string | undefined) => WALLPAPER_PRESETS.find((p) => p.id === id);
