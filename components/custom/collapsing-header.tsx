import { Text } from '@/components/ui/text';
import { useAppSettings } from '@/lib/app-settings';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { Platform, View } from 'react-native';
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

/**
 * Browsers that can tie an animation to a scroll position move the title with CSS
 * alone, in step with the page. Scroll events reach JavaScript a little late, so
 * there the title visibly lagged.
 */
const CSS_DRIVEN =
  Platform.OS === 'web' &&
  typeof document !== 'undefined' &&
  CSS.supports('timeline-scope: --a') &&
  CSS.supports('animation-timeline: --a');

if (CSS_DRIVEN) {
  const style = document.createElement('style');
  // The page's ScrollView has to come right after its TopBar, as siblings.
  style.textContent = `
    :has(> .top-bar) { timeline-scope: --page-scroll; }
    .top-bar + * { scroll-timeline: --page-scroll y; }
    .top-bar-title {
      transform: translateY(${BAR_HEIGHT}px);
      transform-origin: top left;
      will-change: transform;
      animation: top-bar-title 1ms linear both;
      animation-timeline: --page-scroll;
      animation-range: 0px ${LARGE_TITLE_HEIGHT}px;
    }
    @keyframes top-bar-title {
      from { transform: translateY(${BAR_HEIGHT}px) scale(1); }
      to { transform: translateY(${SMALL_TOP}px) scale(${SMALL_SCALE}); }
    }
  `;
  document.head.appendChild(style);
}

type TitleProps = { scrollY: SharedValue<number>; children: React.ReactNode };

function CssTitle({ children }: TitleProps) {
  return (
    <View className="top-bar-title absolute left-4 top-0" pointerEvents="none">
      {children}
    </View>
  );
}

function AnimatedTitle({ scrollY, children }: TitleProps) {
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
  return (
    <Animated.View
      style={[{ transformOrigin: 'top left' }, titleStyle]}
      className="absolute left-4 top-0"
      pointerEvents="none">
      {children}
    </Animated.View>
  );
}

const Title = CSS_DRIVEN ? CssTitle : AnimatedTitle;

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

  if (!showPageTitles && !right) return null;
  return (
    // Above the page, because the large title hangs below the bar.
    <View style={{ zIndex: 1 }} className="top-bar h-14 flex-row items-center justify-end px-4" pointerEvents="box-none">
      {showPageTitles && (
        <Title scrollY={scrollY}>
          <Text role="heading" className="text-4xl font-bold" numberOfLines={1}>
            {title}
          </Text>
        </Title>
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
