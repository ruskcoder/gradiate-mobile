import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { COLOR_THEMES, DEFAULT_COLOR_THEME_ID, getColorThemeById } from '@/lib/color-themes';
import { useIsGlass } from '@/lib/glass';
import { toHex } from '@/lib/resolve-theme-color';
import { useCurrentUser, useStore } from '@/lib/store';
import { DEFAULT_WALLPAPER } from '@/lib/wallpaper-presets';
import { View } from 'react-native';
import { useUniwind } from 'uniwind';

function ThemeSwatchDots({ id }: { id: string }) {
  const { theme: mode } = useUniwind();
  const theme = getColorThemeById(id);
  if (!theme) return null;
  const vars = mode === 'dark' ? theme.json.cssVars.dark : theme.json.cssVars.light;

  return (
    <View className="flex-row gap-1">
      {[vars.primary, vars.accent, vars.secondary, vars.border].filter(Boolean).map((color, i) => (
        <View
          key={i}
          className="h-4 w-4 rounded-md border border-border"
          style={{ backgroundColor: toHex(color) }}
        />
      ))}
    </View>
  );
}

export function ColorThemePicker() {
  const user = useCurrentUser();
  const changeUserData = useStore((s) => s.changeUserData);
  const glass = useIsGlass();
  // In glass the colours come from either a wallpaper or a colour theme, never both.
  const fromWallpaper = glass && (user?.wallpaperPreset ?? DEFAULT_WALLPAPER) !== 'theme';
  const selectedId = user?.colorTheme ?? DEFAULT_COLOR_THEME_ID;

  function handleSelect(id: string) {
    if (!getColorThemeById(id)) return;
    // The root layout applies it as soon as it changes.
    changeUserData('colorTheme', id);
    if (glass) changeUserData('wallpaperPreset', 'theme');
  }

  const selectedTheme = fromWallpaper ? undefined : getColorThemeById(selectedId);

  return (
    <Select
      value={selectedTheme ? { value: selectedTheme.id, label: selectedTheme.name } : undefined}
      onValueChange={(option) => option && handleSelect(option.value)}>
      <SelectTrigger className="w-full">
        <View className="flex-1 flex-row items-center gap-2">
          {selectedTheme && <ThemeSwatchDots id={selectedTheme.id} />}
          <SelectValue placeholder={fromWallpaper ? 'From wallpaper' : 'Select a theme'} />
        </View>
      </SelectTrigger>
      <SelectContent className="w-72">
        {COLOR_THEMES.map((theme) => (
          <SelectItem key={theme.id} value={theme.id} label={theme.name}>
            <ThemeSwatchDots id={theme.id} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
