import { Text } from '@/components/ui/text';
import { useAppSettings } from '@/lib/app-settings';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

/**
 * Material's large top app bar. `TopBar` stays pinned above the ScrollView and owns
 * the title, which starts in the empty `LargeTitleSpace` at the top of the page and
 * slides up into the bar, shrinking, as that space scrolls away. Only the title is
 * transformed, never resized, so the page doesn't jump while scrolling.
 */
const BAR_HEIGHT = 56;
const LARGE_TITLE_HEIGHT = 56;
/** Line height and font size of `text-4xl`, and the font size in the collapsed bar. */
const LINE_HEIGHT = 40;
const LARGE_FONT = 36;
const SMALL_SCALE = 20 / LARGE_FONT;
/** Centers the shrunken title in the bar. */
const SMALL_TOP = (BAR_HEIGHT - LINE_HEIGHT * SMALL_SCALE) / 2;

export function TopBar({
  title,
  scrollY,
  right,
}: {
  title: string;
  /** Scroll position of the page, from `useCollapseOnScroll`. */
  scrollY: SharedValue<number>;
  right?: React.ReactNode;
}) {
  const { showPageTitles } = useAppSettings();
  const titleStyle = useAnimatedStyle(() => {
    const y = scrollY.value;
    const range = [0, LARGE_TITLE_HEIGHT];
    return {
      transform: [
        // Past the top (iOS bounce) the title moves down with the page.
        { translateY: y < 0 ? BAR_HEIGHT - y : interpolate(y, range, [BAR_HEIGHT, SMALL_TOP], 'clamp') },
        { scale: interpolate(y, range, [1, SMALL_SCALE], 'clamp') },
      ],
    };
  });

  if (!showPageTitles && !right) return null;
  return (
    // Above the page, because the large title hangs below the bar.
    <View style={{ zIndex: 1 }} className="h-14 flex-row items-center justify-end px-4" pointerEvents="box-none">
      {showPageTitles && (
        <Animated.View
          style={[{ transformOrigin: 'top left' }, titleStyle]}
          className="absolute left-4 top-0"
          pointerEvents="none">
          <Text role="heading" className="text-4xl font-bold" numberOfLines={1}>
            {title}
          </Text>
        </Animated.View>
      )}
      {right}
    </View>
  );
}

/** First child of the page's ScrollView: the room the large title occupies. */
export function LargeTitleSpace({ className }: { className?: string }) {
  const { showPageTitles } = useAppSettings();
  if (!showPageTitles) return null;
  return <View style={{ height: LARGE_TITLE_HEIGHT }} className={cn(className)} />;
}
