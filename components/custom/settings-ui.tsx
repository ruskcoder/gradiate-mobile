import { GlassView } from '@/components/ui/glass-card';
import { PresetArt } from '@/components/custom/glass-backdrop';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useAppSettings } from '@/lib/app-settings';
import { useIsGlass } from '@/lib/glass';
import { cn } from '@/lib/utils';
import type { WallpaperPreset } from '@/lib/wallpaper-presets';
import { Check, ChevronDown, type LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

/** A collapsible card of settings. */
export function SettingsCard({
  icon,
  iconClass,
  title,
  open,
  onOpenChange,
  children,
}: {
  icon: LucideIcon;
  iconClass: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const { animationsEnabled } = useAppSettings();
  const progress = useSharedValue(open ? 1 : 0);

  React.useEffect(() => {
    progress.value = withTiming(open ? 1 : 0, { duration: animationsEnabled ? 200 : 0 });
  }, [open, animationsEnabled, progress]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.value * 180}deg` }],
  }));

  return (
    <GlassView className="overflow-hidden rounded-3xl border border-panel-border bg-card">
      <Pressable
        onPress={() => onOpenChange(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        className="flex-row items-center gap-3 px-5 py-4 active:bg-accent/40">
        <View className="size-6 items-center justify-center">
          <Icon as={icon} className={cn('size-5', iconClass)} />
        </View>
        <Text className="flex-1 text-lg font-semibold">{title}</Text>
        <Animated.View style={chevronStyle}>
          <Icon as={ChevronDown} className="size-5 text-muted-foreground" />
        </Animated.View>
      </Pressable>
      {/* Fades in rather than growing: animating the height would lay out the
          whole screen again on every frame. */}
      {open && (
        <Animated.View entering={animationsEnabled ? FadeIn.duration(200) : undefined}>
          <View className="gap-5 px-5 pb-5 pt-1">{children}</View>
        </Animated.View>
      )}
    </GlassView>
  );
}

/** A label on the left and its control on the right. [onPress] makes the label a target too. */
export function SettingRow({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress?: () => void;
  children: React.ReactNode;
}) {
  return (
    <View className="min-h-9 flex-row items-center justify-between gap-4">
      <Pressable onPress={onPress} disabled={!onPress} className="flex-1 py-1.5">
        <Text className="text-sm font-medium">{label}</Text>
      </Pressable>
      {children}
    </View>
  );
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  icon: LucideIcon;
  iconClass: string;
  disabled?: boolean;
}

const CHOICE_PADDING = 6;
const CHOICE_GAP = 4;

/** Big choice buttons with a pill that slides to the chosen one (Classic / Blur, Light / Dark). */
export function ChoiceTabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: ChoiceOption<T>[];
}) {
  const glass = useIsGlass();
  const { animationsEnabled } = useAppSettings();
  const [width, setWidth] = React.useState(0);
  const pillWidth = Math.max(
    0,
    (width - CHOICE_PADDING * 2 - CHOICE_GAP * (options.length - 1)) / options.length
  );
  const index = options.findIndex((o) => o.value === value);
  // Three choices only fit a phone's width with smaller icons and text.
  const compact = options.length > 2;

  // Moves in steps rather than pixels, so the first measurement doesn't animate.
  const position = useSharedValue(index);
  React.useEffect(() => {
    position.value = withTiming(index, { duration: animationsEnabled ? 250 : 0 });
  }, [index, animationsEnabled, position]);
  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: position.value * (pillWidth + CHOICE_GAP) }],
  }));

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="radiogroup"
      className="flex-row rounded-2xl bg-muted"
      style={{ padding: CHOICE_PADDING, gap: CHOICE_GAP }}>
      {width > 0 && index >= 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              left: CHOICE_PADDING,
              top: CHOICE_PADDING,
              bottom: CHOICE_PADDING,
              width: pillWidth,
            },
            pillStyle,
          ]}
          className={cn('rounded-xl', glass ? 'bg-foreground/14' : 'bg-background')}
        />
      )}
      {options.map((o) => (
        <Pressable
          key={o.value}
          disabled={o.disabled}
          onPress={() => onChange(o.value)}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === o.value, disabled: !!o.disabled }}
          className={cn(
            'flex-1 flex-row items-center rounded-xl py-3 active:opacity-70',
            compact ? 'justify-center gap-1.5 px-1' : 'gap-3 px-3',
            o.disabled && 'opacity-40'
          )}>
          <View className={cn('items-center justify-center', compact ? 'size-5' : 'size-8')}>
            <Icon as={o.icon} className={cn(compact ? 'size-5' : 'size-6', o.iconClass)} />
          </View>
          <Text
            numberOfLines={1}
            className={cn(
              'font-semibold',
              compact && 'text-sm',
              value === o.value ? 'text-foreground' : 'text-muted-foreground'
            )}>
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const SWATCH_GAP = 12;
const MIN_SWATCH_WIDTH = 88;

/** Lays swatches out in as many equal columns as fit. */
export function SwatchGrid({ children }: { children: React.ReactNode }) {
  const [width, setWidth] = React.useState(0);
  const columns = Math.max(2, Math.floor((width + SWATCH_GAP) / (MIN_SWATCH_WIDTH + SWATCH_GAP)));
  // Rounded down, or a fraction of a pixel pushes the last column to the next row.
  const swatchWidth = Math.floor((width - SWATCH_GAP * (columns - 1)) / columns);
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      className="flex-row flex-wrap"
      style={{ gap: SWATCH_GAP }}>
      {width > 0 &&
        React.Children.map(children, (child) => <View style={{ width: swatchWidth }}>{child}</View>)}
    </View>
  );
}

/** One wallpaper choice: a thumbnail with its name under it. */
export function WallpaperSwatch({
  label,
  selected,
  disabled,
  onPress,
  preset,
  children,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  preset?: WallpaperPreset;
  children?: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !!disabled }}
      className="gap-1.5 active:opacity-70">
      <View
        style={{ aspectRatio: 16 / 10 }}
        className={cn(
          'w-full overflow-hidden rounded-xl border-2',
          selected ? 'border-primary' : 'border-transparent'
        )}>
        {preset ? <PresetArt preset={preset} /> : children}
        {selected && (
          <View className="absolute right-1.5 top-1.5 size-5 items-center justify-center rounded-full bg-primary">
            <Icon as={Check} className="size-3 text-primary-foreground" />
          </View>
        )}
      </View>
      <Text
        numberOfLines={1}
        className={cn('text-xs', selected ? 'font-medium text-foreground' : 'text-muted-foreground')}>
        {label}
      </Text>
    </Pressable>
  );
}
