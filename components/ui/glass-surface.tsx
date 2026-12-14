import { GlassFill } from '@/components/custom/glass-backdrop';
import { useIsGlass } from '@/lib/glass';
import { cn } from '@/lib/utils';
import { BlurView } from 'expo-blur';
import { Platform, StyleSheet, View } from 'react-native';

/**
 * For the content of a dialog or popup: in the glass interface, replaces its solid
 * background with blur. Pair it with a `<GlassSurface>` as the first child.
 */
export function useGlassContentClass(): string | false {
  const glass = useIsGlass();
  return (
    glass &&
    Platform.select({
      web: 'bg-popover backdrop-blur-xl backdrop-saturate-[1.6]',
      default: 'bg-transparent',
    })
  );
}

/** The glass fill behind a popup's content. [className] sets its radius. */
export function GlassSurface({ className }: { className?: string }) {
  const glass = useIsGlass();
  // Web blurs with CSS on the content itself (useGlassContentClass).
  if (!glass || Platform.OS === 'web') return null;
  return (
    <View
      pointerEvents="none"
      className={cn('absolute bottom-0 left-0 right-0 top-0 overflow-hidden', className)}>
      {Platform.OS === 'ios' ? (
        <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
      ) : (
        // Android has no cheap live blur (it needs the whole app re-recorded
        // through a wrapper view), so this shows the already blurred wallpaper.
        <GlassFill />
      )}
      <View className="absolute bottom-0 left-0 right-0 top-0 bg-popover" />
    </View>
  );
}
