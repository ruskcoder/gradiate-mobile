import { useThemeVars } from '@/lib/glass';
import { toHex } from '@/lib/resolve-theme-color';

/** Resolves the app's current primary-foreground color (text color on primary background)
 *  as a hex string, for spots that need to match the button text color. */
export function usePrimaryForegroundColor(): string {
  const vars = useThemeVars();
  return vars['primary-foreground'] ? toHex(vars['primary-foreground']) : '#fafafa';
}
