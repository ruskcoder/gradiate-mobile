import { useThemeVars } from '@/lib/glass';
import { toHex } from '@/lib/resolve-theme-color';

/** Resolves the app's current primary color as a hex string, for the rare
 *  spots (e.g. SVG strokes) that can't be styled with a `text-primary`/
 *  `bg-primary` className directly. Sourced from the current account's
 *  colours so it tracks the picker live. */
export function usePrimaryColor(): string {
  const vars = useThemeVars();
  return vars.primary ? toHex(vars.primary) : '#2563eb';
}
