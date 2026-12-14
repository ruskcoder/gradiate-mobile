/**
 * Colour themes made from a wallpaper, kept in step with gradexis-web's copy.
 *
 * In the glass interface the user either
 * picks a colour theme or a wallpaper; with a wallpaper, the theme comes from its
 * key colour, so Dune turns the app orange rather than leaving it blue.
 *
 * Like Wave's waveColors(): the seed only gives the hue and how colourful things
 * are, and each role has a fixed lightness, so any seed stays readable. Glass is
 * dark-only, so only the dark scheme is built.
 */

import { findPreset, DEFAULT_WALLPAPER } from './wallpaper-presets'

type Oklch = { l: number; c: number; h: number }

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)

export function hexToOklch(hex: string): Oklch {
  const n = parseInt(hex.replace('#', ''), 16)
  const r = toLinear(((n >> 16) & 255) / 255)
  const g = toLinear(((n >> 8) & 255) / 255)
  const b = toLinear((n & 255) / 255)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const h = (Math.atan2(B, A) * 180) / Math.PI
  return { l: L, c: Math.hypot(A, B), h: h < 0 ? h + 360 : h }
}

const ok = (l: number, c: number, h: number, alpha?: number) =>
  `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)}${alpha === undefined ? '' : ` / ${alpha}`})`

/** Theme variables (without the leading --) for a dark theme built on [seed]. */
export function themeFromSeed(seed: string): Record<string, string> {
  const { c: seedC, h } = hexToOklch(seed)
  const c = Math.min(Math.max(seedC, 0.02), 0.16)
  const primary = ok(0.8, c, h)
  const foreground = ok(0.97, 0.01, h)
  const background = ok(0.17, Math.min(c * 0.25, 0.03), h)
  const raised = ok(0.24, Math.min(c * 0.3, 0.035), h)
  const line = ok(0.33, Math.min(c * 0.3, 0.03), h)
  return {
    background,
    foreground,
    card: raised,
    'card-foreground': foreground,
    popover: raised,
    'popover-foreground': foreground,
    primary,
    'primary-foreground': ok(0.22, Math.min(c, 0.05), h),
    secondary: raised,
    'secondary-foreground': foreground,
    muted: raised,
    'muted-foreground': ok(0.76, 0.025, h),
    accent: line,
    'accent-foreground': foreground,
    destructive: 'oklch(0.704 0.191 22.216)',
    'destructive-foreground': foreground,
    border: line,
    input: line,
    ring: ok(0.7, c * 0.8, h),
    'chart-1': ok(0.86, c * 0.8, h),
    'chart-2': ok(0.74, c, h),
    'chart-3': ok(0.64, c, h),
    'chart-4': ok(0.54, c * 0.9, h),
    'chart-5': ok(0.45, c * 0.8, h),
    sidebar: background,
    'sidebar-foreground': foreground,
    'sidebar-primary': primary,
    'sidebar-primary-foreground': ok(0.22, Math.min(c, 0.05), h),
    'sidebar-accent': raised,
    'sidebar-accent-foreground': foreground,
    'sidebar-border': line,
    'sidebar-ring': ok(0.7, c * 0.8, h),
  }
}

/**
 * The seed colour the user's theme should come from, or null when they use a
 * colour theme instead (classic interface, or "Color theme" picked in glass).
 */
export function wallpaperSeedFor(user: {
  uiStyle?: string
  wallpaperPreset?: string
  wallpaperVersion?: number
  wallpaperSeed?: string
} | null | undefined): string | null {
  if (!user || user.uiStyle !== 'glass') return null
  const choice = user.wallpaperPreset ?? DEFAULT_WALLPAPER
  if (choice === 'theme') return null
  if (choice === 'custom') return user.wallpaperVersion && user.wallpaperSeed ? user.wallpaperSeed : null
  return findPreset(choice)?.seed ?? null
}
