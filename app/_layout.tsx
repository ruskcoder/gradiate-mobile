import '@/global.css';
import { GlassScreen, GlassStatusBar } from '@/components/custom/glass-backdrop';
import { InstallPrompt } from '@/components/custom/install-prompt';
import { applyColorTheme, applyGlassTheme } from '@/lib/apply-color-theme';
import { BELL_SCHEDULES_VERSION, migrateBellSchedules } from '@/lib/bell-schedules';
import { AppSettingsProvider } from '@/lib/app-settings';
import { FONTS } from '@/lib/fonts';
import { installBrowserBack } from '@/lib/browser-back';
import { registerServiceWorker, setBrowserThemeColor } from '@/lib/pwa';
import { DEFAULT_COLOR_THEME_ID, getColorThemeById } from '@/lib/color-themes';
import { isGlassUser, themeVarsFor, useThemeVars } from '@/lib/glass';
import { setGradesNotificationsEnabled } from '@/lib/grades-notifications-task';
import { subscribeForPush } from '@/lib/push-subscribe';
import { startGradesWidgetSync } from '@/lib/grades-widget';
import { useCurrentUser, useStore } from '@/lib/store';
import { NAV_THEME } from '@/lib/theme';
import { toHex } from '@/lib/resolve-theme-color';
import { wallpaperSeedFor } from '@/lib/wallpaper-theme';
import { useColorScheme } from '@/lib/useColorScheme';
import { ThemeProvider } from 'expo-router/react-navigation';
import { PortalHost } from '@rn-primitives/portal';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { Stack, usePathname, useRouter } from 'expo-router';
import { Stack as JsStack } from 'expo-router/js-stack';
import { StatusBar } from 'expo-status-bar';
import * as React from 'react';
import { useUniwind } from 'uniwind';
import { AppState, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

export { ErrorBoundary } from 'expo-router';

// Web: has to be in place before the router starts listening to browser history.
installBrowserBack();
registerServiceWorker();

// Hidden once the fonts are ready, below.
if (Platform.OS !== 'web') void SplashScreen.preventAutoHideAsync().catch(() => {});

// Keep the Android home-screen widget in step with stored grades.
startGradesWidgetSync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONTS);
  // Native text keeps the font it was first drawn with, so wait behind the splash
  // screen. A browser swaps the font in by itself.
  const ready = Platform.OS === 'web' || fontsLoaded || !!fontError;
  React.useEffect(() => {
    if (ready && Platform.OS !== 'web') void SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppSettingsProvider>
          <AppContent />
        </AppSettingsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** Login has its own wallpaper; every other screen gets the glass backdrop when it's on. */
function renderScreenLayout({
  route,
  children,
}: {
  route: { name: string };
  children: React.ReactElement;
}) {
  return route.name === 'login' ? children : <GlassScreen>{children}</GlassScreen>;
}

function AppContent() {
  const { theme } = useUniwind();
  const insets = useSafeAreaInsets();
  const { setColorScheme } = useColorScheme();
  const pathname = usePathname();
  const router = useRouter();
  // The login screen wants a true edge-to-edge background (its wallpaper
  // extends behind the status bar). Reserving top padding here — necessary
  // for every other screen — would paint an opaque band over that area
  // first, and react-native-screens clips each screen to its own bounds so
  // login's own negative-offset trick can't escape it. Skip the padding for
  // just that route instead.
  const isFullBleed = pathname === '/login';

  const user = useCurrentUser();
  const isGlass = isGlassUser(user);
  const themeVars = useThemeVars();
  const navTheme = NAV_THEME[theme ?? 'light'];
  const glassBackground = isGlass ? toHex(themeVars.background) : null;
  const currentTheme = React.useMemo(
    () =>
      glassBackground
        ? { ...navTheme, colors: { ...navTheme.colors, background: glassBackground } }
        : navTheme,
    [navTheme, glassBackground]
  );
  const notificationsEnabled = !!user && user.notificationsEnabled !== false;
  const notificationAccountKey = user
    ? `${user.platform}|${user.username}|${user.link}`
    : '';

  // Apply the current account's color theme (or "default" when logged out /
  // unset). This has to run even for the default theme — global.css's raw
  // `oklch(...)` custom properties are only ever resolved to real colors for
  // React Native by `applyColorTheme`'s hex conversion; left untouched, native
  // views (e.g. Select's border/background) can fail to pick up those CSS vars
  // at all. Re-runs when the account (or its choice) changes, so a fresh login
  // immediately paints that user's theme.
  // In glass the colours may come from the wallpaper instead (lib/glass.ts).
  const wallpaperSeed = wallpaperSeedFor(user);
  React.useEffect(() => {
    if (isGlass) {
      applyGlassTheme(themeVarsFor(user, 'dark'));
      return;
    }
    const colorTheme = getColorThemeById(user?.colorTheme ?? DEFAULT_COLOR_THEME_ID);
    if (colorTheme) {
      applyColorTheme(colorTheme.json);
    }
    // `user` changes on every stored grade; only these decide the colours.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.colorTheme, isGlass, wallpaperSeed]);

  // Glass is dark-only. Settings asks before switching; this also catches a glass
  // setting restored from a backup made in light mode.
  const lightGlass = isGlass && user?.theme !== 'dark';
  React.useEffect(() => {
    if (lightGlass) useStore.getState().changeUserData('theme', 'dark');
  }, [lightGlass]);

  // Restore the current account's light/dark/system mode.
  React.useEffect(() => {
    setColorScheme(user?.theme ?? 'light');
  }, [user?.theme, setColorScheme]);

  // Keep the hourly background grades-check task in sync with the current
  // account's notification setting (also re-registers it on cold start so it
  // survives app restarts, since the OS can clear task registrations).
  React.useEffect(() => {
    setGradesNotificationsEnabled(notificationsEnabled);
    // Register this device's Expo push token with the API so the server's
    // periodic trigger can wake us to fetch. Primary path; the background task
    // above is the fallback. Safe to call on every load (API upserts).
    subscribeForPush();
  }, [
    notificationAccountKey,
    notificationsEnabled,
  ]);

  // Re-lock GPA/rank/transcripts whenever the app leaves the foreground.
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') useStore.getState().setPrivacyUnlocked(false);
    });
    return () => sub.remove();
  }, []);

  // Apply this year's built-in bell schedules once per account.
  React.useEffect(() => {
    const next = migrateBellSchedules(user);
    if (!next) return;
    const { changeUserData } = useStore.getState();
    changeUserData('bellSchedules', next);
    changeUserData('bellSchedulesVersion', BELL_SCHEDULES_VERSION);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notificationAccountKey, user?.bellSchedulesVersion]);

  // A background API call found the current session/password invalid (see
  // `handleAuthError` in lib/grades-api.ts). Bounce to /login from wherever
  // the user currently is — login.tsx itself reads the store's reauth fields
  // to jump straight to the locked-username credentials page.
  const reauthUsername = useStore((s) => s.reauthUsername);
  React.useEffect(() => {
    if (reauthUsername && pathname !== '/login') {
      router.replace('/login');
    }
  }, [reauthUsername, pathname, router]);

  // Keep the native root window background in sync with the theme so there's
  // no white/black flash behind the status bar or during screen transitions.
  React.useEffect(() => {
    SystemUI.setBackgroundColorAsync(currentTheme.colors.background);
    setBrowserThemeColor(String(currentTheme.colors.background), theme === 'dark');
  }, [currentTheme.colors.background, theme]);

  return (
    <ThemeProvider value={currentTheme}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <View
        style={{
          paddingTop: isFullBleed ? 0 : insets.top,
          backgroundColor: currentTheme.colors.background,
        }}
        className="flex-1"
      >
        {isGlass && !isFullBleed && <GlassStatusBar />}
        {Platform.OS === 'web' ? (
          // Web: the native stack (react-native-screens) has no transitions in
          // a browser, so use the JS stack there for an iOS-style slide.
          <JsStack
            screenLayout={renderScreenLayout}
            screenOptions={{
              headerShown: false,
              animation: 'slide_from_right',
              gestureEnabled: true,
              // `flex: 1` keeps each screen exactly viewport-sized. At phone sizes the
              // JS stack otherwise lets it grow with its content and expects the
              // document to scroll, which it can't here, so ScrollViews never scrolled.
              cardStyle: { flex: 1, backgroundColor: currentTheme.colors.background },
            }}
          />
        ) : (
        <Stack
          screenLayout={renderScreenLayout}
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: currentTheme.colors.background },
            // react-native-screens freezes/detaches inactive screens to save
            // memory. The screen revealed by a back-navigation had been
            // frozen, so it needs a frame to re-attach/repaint — that gap is
            // the black flash on pop (forward pushes never hit this because
            // the new screen mounts fresh with contentStyle already applied).
            freezeOnBlur: false,
          }}
        />
        )}
      </View>
      <InstallPrompt />
      <PortalHost />
    </ThemeProvider>
  );
}
