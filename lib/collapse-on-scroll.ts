import * as React from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { Easing, makeMutable, useSharedValue, withTiming } from 'react-native-reanimated';

/** How far to scroll in one direction before the tab bar reacts. */
const THRESHOLD = 12;

/** 0 = the large tab bar, 1 = the small one. Shared by the tab screens and the bar. */
export const tabBarCollapse = makeMutable(0);

let collapsed = false;

function setTabBarCollapsed(next: boolean) {
  if (next === collapsed) return;
  collapsed = next;
  tabBarCollapse.value = withTiming(next ? 1 : 0, {
    duration: 220,
    easing: Easing.out(Easing.cubic),
  });
}

export const expandTabBar = () => setTabBarCollapsed(false);

/**
 * For the main pages: `scrollProps` go on the ScrollView and shrink the tab bar on
 * the way down and restore it on the way up; `scrollY` drives the page's title
 * (components/custom/collapsing-header.tsx).
 */
export function useCollapseOnScroll() {
  const scrollY = useSharedValue(0);
  // Where the current direction of travel started.
  const anchor = React.useRef(0);
  const last = React.useRef(0);

  const onScroll = React.useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    scrollY.set(contentOffset.y);
    const max = Math.max(0, contentSize.height - layoutMeasurement.height);
    // Clamped so iOS's bounce at either end doesn't count as scrolling back.
    const y = Math.min(Math.max(contentOffset.y, 0), max);
    const down = y > last.current;
    const wasDown = last.current > anchor.current;
    if (y !== last.current && down !== wasDown) anchor.current = last.current;
    last.current = y;

    if (y <= THRESHOLD) setTabBarCollapsed(false);
    else if (y - anchor.current > THRESHOLD) setTabBarCollapsed(true);
    else if (anchor.current - y > THRESHOLD) setTabBarCollapsed(false);
  }, [scrollY]);

  // Every event: a limit of 16 ms also skipped frames that came slightly early, and
  // half of them on a 120 Hz screen.
  return { scrollY, scrollProps: { onScroll, scrollEventThrottle: 1 } };
}
