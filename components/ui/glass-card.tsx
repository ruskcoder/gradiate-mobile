import { GlassTargetContext } from '@/components/custom/glass-backdrop';
import { useIsGlass } from '@/lib/glass';
import { cn } from '@/lib/utils';
import { BlurView } from 'expo-blur';
import * as React from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useUniwind } from 'uniwind';

/**
 * Cards and rows that blur the wallpaper behind them in the glass interface. Use
 * them in place of a View or Pressable whose className has `bg-card` or `bg-row`;
 * in the classic interface they are exactly that View or Pressable.
 */

/**
 * Far stronger than the web app's 24px: the wallpaper is already blurred, so it
 * takes this much to visibly smear its colours together within a row. It is an
 * inline style because React Native's types don't know the property.
 */
const WEB_BLUR = {
  backdropFilter: 'blur(80px) saturate(1.5)',
  borderRadius: 'inherit',
} as unknown as ViewStyle;

/** The card's own background in [className], if it has one. */
const tintOf = (className?: string) => className?.match(/(?:^|\s)(bg-card|bg-row)(?=\s|$)/)?.[1];

/** The blur and the [tint] over it, filling a card that clips its corners. */
export const GlassCardFill = React.memo(function GlassCardFill({ tint }: { tint: string }) {
  const target = React.useContext(GlassTargetContext);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Platform.OS === 'web' ? (
        <View style={[StyleSheet.absoluteFill, WEB_BLUR]} />
      ) : Platform.OS === 'ios' ? (
        <BlurView intensity={80} tint="systemUltraThinMaterialDark" style={StyleSheet.absoluteFill} />
      ) : (
        // Only the still wallpaper is blurred. Blurring the live screen means
        // recapturing it every frame, which makes scrolling stutter. Intensity
        // also sets how dark the tint is, so the reduction factor (which divides
        // it) is what makes the blur strong.
        target && (
          <BlurView
            blurTarget={target}
            blurMethod="dimezisBlurViewSdk31Plus"
            intensity={20}
            blurReductionFactor={0.12}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
        )
      )}
      <View style={StyleSheet.absoluteFill} className={tint} />
    </View>
  );
});

export function GlassView({
  className,
  children,
  ...props
}: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  const glass = useIsGlass();
  const tint = tintOf(className);
  if (!glass || !tint) {
    return (
      <View className={className} {...props}>
        {children}
      </View>
    );
  }
  return (
    <View className={cn(className, 'overflow-hidden bg-transparent')} {...props}>
      <GlassCardFill tint={tint} />
      {children}
    </View>
  );
}

/** Keeps a pressed card's colour where the ripple shows the press instead. */
const ACTIVE_TINT: Record<string, string> = {
  'bg-card': 'active:bg-card',
  'bg-row': 'active:bg-row',
};

/**
 * A pressed card turns `active:bg-accent`, or ripples on Android. With [blur] off
 * it is only a tint over the wallpaper, which the backdrop has already blurred.
 */
export function GlassPressable({
  className,
  children,
  blur = true,
  ...props
}: Omit<React.ComponentProps<typeof Pressable>, 'children'> &
  React.RefAttributes<View> & { children?: React.ReactNode; blur?: boolean }) {
  const glass = useIsGlass();
  const { theme } = useUniwind();
  const tint = tintOf(className);
  const highlights = !!className?.includes('active:bg-accent');
  const ripples = Platform.OS === 'android' && highlights && !!tint;
  const ripple = React.useMemo(
    () =>
      ripples
        ? {
            color: theme === 'dark' ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.12)',
            // Over the content: the blur would cover one drawn as a background.
            foreground: true,
          }
        : undefined,
    [ripples, theme]
  );
  if (!glass || !tint || !blur) {
    return (
      <Pressable
        // Clipping keeps the ripple inside the rounded corners.
        className={ripples ? cn(className, 'overflow-hidden', ACTIVE_TINT[tint]) : className}
        android_ripple={ripple}
        {...props}>
        {children}
      </Pressable>
    );
  }
  // The fill covers the Pressable's own background, so it shows the press instead.
  const pressedTint = highlights && !ripples ? 'bg-accent' : tint;
  return (
    <Pressable
      className={cn(className, 'overflow-hidden bg-transparent active:bg-transparent')}
      android_ripple={ripple}
      {...props}>
      {({ pressed }) => (
        <>
          <GlassCardFill tint={pressed ? pressedTint : tint} />
          {children}
        </>
      )}
    </Pressable>
  );
}
