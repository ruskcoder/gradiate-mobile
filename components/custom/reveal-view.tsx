import { GRADES_STANDALONE_CONTENT_REVEAL_DELAY_MS } from '@/lib/constants';
import * as React from 'react';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

/**
 * Fades its content in while sliding it up 16px, once, on mount — the same
 * motion as a single grade row's reveal (see ReorderableRow).
 *
 * Deliberately a shared value rather than an `entering` Keyframe: on web,
 * Reanimated finishes a custom Keyframe entrance by pinning the element
 * `position: absolute`, which pulls it out of flow and lets whatever comes
 * next slide up underneath it.
 */
export function RevealView({
  animate,
  style,
  ...props
}: React.ComponentProps<typeof Animated.View> & { animate: boolean }) {
  const reveal = useSharedValue(animate ? 0 : 1);

  React.useEffect(() => {
    reveal.value = animate
      ? withDelay(
          GRADES_STANDALONE_CONTENT_REVEAL_DELAY_MS,
          withTiming(1, { duration: 160, easing: Easing.inOut(Easing.quad) })
        )
      : 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const revealStyle = useAnimatedStyle(() => ({
    opacity: reveal.value,
    transform: [{ translateY: (1 - reveal.value) * 16 }],
  }));

  return <Animated.View style={[style, revealStyle]} {...props} />;
}
