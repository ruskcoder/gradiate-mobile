import { GlassBackdrop } from '@/components/custom/glass-backdrop';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useAppSettings } from '@/lib/app-settings';
import { useIsGlass } from '@/lib/glass';
import { useStore } from '@/lib/store';
import { expandTabBar, tabBarCollapse } from '@/lib/collapse-on-scroll';
import { cn } from '@/lib/utils';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { BlurView } from 'expo-blur';
import type { LucideIcon } from 'lucide-react-native';
import { Calculator, GraduationCap, LibraryBig, Settings as SettingsIcon } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUniwind } from 'uniwind';

const TAB_ICONS: Record<string, LucideIcon> = {
  grades: GraduationCap,
  academics: LibraryBig,
  tools: Calculator,
  settings: SettingsIcon,
};

const TAB_LABELS: Record<string, string> = {
  grades: 'Grades',
  academics: 'Academics',
  tools: 'Tools',
  settings: 'Settings',
};

// The bar starts large (icon and label) and shrinks to icons only while scrolling
// down (lib/collapse-on-scroll.ts).
const LARGE_HEIGHT = 68;
const SMALL_HEIGHT = 48;
const SMALL_WIDTH = 264;
const LABEL_HEIGHT = 18;
const LABEL_GAP = 4;
const BORDER_WIDTH = 1;
const INDICATOR_INSET = 4;
const MIN_BOTTOM_GAP = 12;

const IS_IOS =
  Platform.OS === 'ios' ||
  (Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    /iPhone|iPad|iPod/.test(navigator.userAgent));

/**
 * iOS reserves much more room than its thin home indicator needs, which left the bar
 * floating high. Android's inset is the real height of the navigation bar.
 */
function bottomGapFor(inset: number): number {
  return Math.max(MIN_BOTTOM_GAP, IS_IOS ? inset - 18 : inset);
}

export function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { tabBarIndicatorEnabled } = useAppSettings();
  const glass = useIsGlass();
  const frame = useSafeAreaFrame();
  const toolMode = useStore((s) => s.toolMode);
  const { theme } = useUniwind();
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = React.useState(windowWidth);

  const bottomGap = bottomGapFor(insets.bottom);
  const leftGap = insets.left + 12;
  const rightGap = insets.right + 12;
  const largeWidth = containerWidth - leftGap - rightGap;
  const smallWidth = Math.min(SMALL_WIDTH, largeWidth);
  const tabCount = state.routes.length;

  const position = useSharedValue(state.index);
  React.useEffect(() => {
    position.set(withTiming(state.index, { duration: 220 }));
  }, [position, state.index]);

  const barStyle = useAnimatedStyle(() => ({
    width: interpolate(tabBarCollapse.value, [0, 1], [largeWidth, smallWidth]),
    height: interpolate(tabBarCollapse.value, [0, 1], [LARGE_HEIGHT, SMALL_HEIGHT]),
  }));

  const indicatorStyle = useAnimatedStyle(() => {
    const width = interpolate(tabBarCollapse.value, [0, 1], [largeWidth, smallWidth]);
    // The tabs lay out inside the border, so leave it out or the indicator drifts.
    const tabWidth = (width - BORDER_WIDTH * 2) / tabCount;
    return {
      width: tabWidth - INDICATOR_INSET * 2,
      transform: [{ translateX: position.value * tabWidth + INDICATOR_INSET }],
    };
  });

  const labelStyle = useAnimatedStyle(() => ({
    // Gone by halfway, so the text isn't seen being squashed.
    opacity: interpolate(tabBarCollapse.value, [0, 0.5], [1, 0], 'clamp'),
    height: interpolate(tabBarCollapse.value, [0, 1], [LABEL_HEIGHT, 0]),
    marginTop: interpolate(tabBarCollapse.value, [0, 1], [LABEL_GAP, 0]),
  }));

  // Keeps the bar's copy of the wallpaper lined up with the real one as it resizes.
  const backdropStyle = useAnimatedStyle(() => {
    const width = interpolate(tabBarCollapse.value, [0, 1], [largeWidth, smallWidth]);
    const height = interpolate(tabBarCollapse.value, [0, 1], [LARGE_HEIGHT, SMALL_HEIGHT]);
    return {
      transform: [
        { translateX: -(leftGap + (largeWidth - width) / 2 + BORDER_WIDTH) },
        { translateY: -(frame.height - bottomGap - height + BORDER_WIDTH) },
      ],
    };
  });

  // While the Grades tab is showing a Tools mode (What If / Impacts / etc.),
  // or the Tools tab was reached directly from a course page (courseId
  // param — see tools.tsx's `fromCourse`), the tab bar is hidden outright —
  // no slide/fade transition. This must come after every hook above so hook
  // order stays identical across renders.
  const focusedRoute = state.routes[state.index];
  const toolsFromCourse = focusedRoute.name === 'tools' && !!(focusedRoute.params as any)?.courseId;
  const hidden = !!toolMode || toolsFromCourse;

  // Every tab starts with the large bar.
  React.useEffect(expandTabBar, [state.index, hidden]);

  if (hidden) return null;

  return (
    <View
      style={{
        paddingBottom: bottomGap,
        paddingLeft: leftGap,
        paddingRight: rightGap,
      }}
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
      className="absolute inset-x-0 bottom-0 items-center"
      pointerEvents="box-none">
      <Animated.View
        style={barStyle}
        className="flex-row overflow-hidden rounded-full border border-border shadow-lg shadow-black/10">
        {glass && Platform.OS === 'android' ? (
          // The wallpaper itself, lined up with the one behind the bar. It is
          // already blurred, so this looks like glass without a live blur (below).
          <View style={StyleSheet.absoluteFill}>
            <Animated.View
              style={[
                { position: 'absolute', width: frame.width, height: frame.height },
                backdropStyle,
              ]}>
              <GlassBackdrop />
            </Animated.View>
            <View style={StyleSheet.absoluteFill} className="bg-popover" />
          </View>
        ) : glass ? (
          <View style={StyleSheet.absoluteFill}>
            <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
            <View style={StyleSheet.absoluteFill} className="bg-popover" />
          </View>
        ) : Platform.OS === 'ios' ? (
          // iOS blur is a cheap native effect — safe to run over scrolling content.
          <BlurView
            intensity={80}
            tint={theme === 'dark' ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          // Android's real blur (`experimentalBlurMethod="dimezisBlurView"`)
          // re-captures and blurs everything behind it every frame, which pegged
          // the UI thread and made scrolling stutter for seconds. A near-opaque
          // themed surface reads as an intentional frosted bar and costs nothing.
          <View style={StyleSheet.absoluteFill} className="bg-card" />
        )}
        {tabBarIndicatorEnabled && Platform.OS === 'ios' && !glass ? (
          <Animated.View
            style={indicatorStyle}
            className="absolute inset-y-1 rounded-full left-0 overflow-hidden"
            pointerEvents="none">
            <BlurView
              intensity={90}
              tint={theme === 'dark' ? 'dark' : 'light'}
              style={{ flex: 1 }}
            />
            <View
              style={[StyleSheet.absoluteFill, { backgroundColor: theme === 'dark' ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.2)' }]}
            />
          </Animated.View>
        ) : tabBarIndicatorEnabled ? (
          <Animated.View
            style={indicatorStyle}
            className={cn('absolute inset-y-1 rounded-full left-0', glass ? 'bg-foreground/14' : 'bg-secondary')}
          />
        ) : null}
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const IconComponent = TAB_ICONS[route.name] ?? GraduationCap;
          const label = TAB_LABELS[route.name] ?? route.name;

          function onPress() {
            expandTabBar();
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          }

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: isFocused }}
              className="flex-1 items-center justify-center active:opacity-70">
              <Icon
                as={IconComponent}
                className={cn('size-6', isFocused ? 'text-primary' : 'text-muted-foreground')}
              />
              <Animated.View style={[{ overflow: 'hidden' }, labelStyle]}>
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.15}
                  className={cn(
                    'text-xs font-medium',
                    isFocused ? 'text-primary' : 'text-muted-foreground'
                  )}>
                  {label}
                </Text>
              </Animated.View>
            </Pressable>
          );
        })}
      </Animated.View>
    </View>
  );
}
