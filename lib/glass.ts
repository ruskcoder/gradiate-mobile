/**
 * The glass ("Blur") interface: which colours the app uses, and how they become
 * translucent. The values mirror gradexis-web's assets/css/glass.css.
 *
 * Layers, bottom to top:
 *   backdrop  the wallpaper, already blurred and tinted (glass-backdrop.tsx);
 *             screens are transparent (`bg-screen`) so it shows through
 *   panels    cards: blur and a thicker tint of the background (`bg-card`)
 *   films     rows and controls: a thin film of the text colour (`bg-row`); rows
 *             blur too (components/ui/glass-card.tsx), except grades items
 *   floating  dialogs and popups, with real blur (components/ui/glass-surface.tsx)
 */
import {
  DEFAULT_COLOR_THEME_ID,
  getColorThemeById,
  type ColorThemeVars,
} from '@/lib/color-themes';
import { withAlpha } from '@/lib/resolve-theme-color';
import { useCurrentUser, type User } from '@/lib/store';
import { themeFromSeed, wallpaperSeedFor } from '@/lib/wallpaper-theme';
import { useMemo } from 'react';
import { useUniwind } from 'uniwind';

/** Corner radius in the glass interface (1rem on the web). */
export const GLASS_RADIUS = 16;

export const isGlassUser = (user: Pick<User, 'uiStyle'> | null | undefined) =>
  user?.uiStyle === 'glass';

export const useIsGlass = () => isGlassUser(useCurrentUser());

/** The opaque theme the user's colours come from: their wallpaper in glass, else their colour theme. */
export function themeVarsFor(user: User | null | undefined, mode: 'light' | 'dark'): ColorThemeVars {
  const seed = wallpaperSeedFor(user);
  if (seed) return themeFromSeed(seed);
  const theme =
    getColorThemeById(user?.colorTheme ?? DEFAULT_COLOR_THEME_ID) ??
    getColorThemeById(DEFAULT_COLOR_THEME_ID);
  return theme?.json.cssVars[mode] ?? {};
}

/** `themeVarsFor` the current user and mode, for places a className can't reach (SVG, native props). */
export function useThemeVars(): ColorThemeVars {
  const user = useCurrentUser();
  const { theme } = useUniwind();
  const mode = theme === 'dark' ? 'dark' : 'light';
  const seed = wallpaperSeedFor(user);
  // Only these inputs matter; `user` itself changes on every stored grade.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => themeVarsFor(user, mode), [user?.colorTheme, seed, mode]);
}

/** [vars] with the surfaces made translucent. Glass is dark-only, so there is one set. */
export function glassVars(vars: ColorThemeVars): ColorThemeVars {
  const tint = (alpha: number) => withAlpha(vars.background, alpha);
  const film = (alpha: number) => withAlpha(vars.foreground, alpha);
  return {
    ...vars,
    card: tint(0.46),
    popover: tint(0.68),
    muted: film(0.09),
    secondary: film(0.1),
    accent: film(0.14),
    input: film(0.18),
    border: film(0.09),
    screen: 'transparent',
    'panel-border': 'transparent',
    row: film(0.07),
  };
}
