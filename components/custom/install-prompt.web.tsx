import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useThemeVars } from '@/lib/glass';
import { Check, Ellipsis, EllipsisVertical, Menu, SquarePlus } from 'lucide-react-native';
import * as React from 'react';
import { Image, ScrollView, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** Chromium's one-tap install, offered only when the browser allows it. */
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type StepIcon =
  | 'safari'
  | 'chrome'
  | 'share'
  | 'more'
  | 'android-menu'
  | 'samsung-menu'
  | 'add'
  | 'android-add'
  | 'confirm';

type Step = { icon: StepIcon; title: string; detail?: string };

const LOGOS = {
  safari: '/install/safari.svg',
  chrome: '/install/chrome.svg',
};

// The browser can offer the install before React mounts, so listen from the start.
let installEvent: InstallEvent | null = null;
const listeners = new Set<() => void>();

function setInstallEvent(event: InstallEvent | null) {
  installEvent = event;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    setInstallEvent(event as InstallEvent);
  });
}

/** Running from the home screen rather than in a browser tab. */
function isInstalled(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // Older iOS only reports it here.
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function iosSteps(ua: string, isPad: boolean): Step[] {
  const add: Step = {
    icon: 'add',
    title: 'Tap “Add to Home Screen”',
    detail: 'Scroll down the list to find it. If it’s missing, tap “View More” first.',
  };

  if (/CriOS\//.test(ua)) {
    return [
      { icon: 'share', title: 'Tap Share', detail: 'It’s at the end of the address bar.' },
      add,
      { icon: 'confirm', title: 'Tap “Add”' },
    ];
  }

  // Other browsers, and the ones built into apps like Instagram, imitate Safari's
  // user agent but add a name of their own.
  const isSafari =
    /Version\/[\d.]+ (Mobile\/\w+ )?Safari\/[\d.]+$/.test(ua) && !/FxiOS|EdgiOS|GSA|OPT/.test(ua);
  // iOS 26 still claims to be iOS 18 in the user agent; Safari's own version is right.
  const version = isSafari ? Number(/Version\/(\d+)/.exec(ua)?.[1]) : null;
  const steps: Step[] = [];

  if (!isSafari) {
    steps.push({
      icon: 'safari',
      title: 'Open this page in Safari',
      detail: `Go to ${window.location.host}`,
    });
  }
  if (isPad) {
    steps.push({ icon: 'share', title: 'Tap Share', detail: 'It’s at the top right of Safari.' });
  } else if (version !== null && version >= 26) {
    steps.push(
      {
        icon: 'more',
        title: 'Tap the three dots',
        detail: 'They’re next to the address bar. If you already see Share, skip this step.',
      },
      { icon: 'share', title: 'Tap Share' }
    );
  } else {
    steps.push({
      icon: 'share',
      title: 'Tap Share',
      detail:
        version === null
          ? 'It’s at the bottom of Safari, or inside the three dots menu.'
          : 'It’s at the bottom of Safari.',
    });
  }
  steps.push(add, {
    icon: 'confirm',
    title: 'Tap “Add”',
    detail: version !== null && version >= 26 ? 'Leave “Open as Web App” turned on.' : undefined,
  });
  return steps;
}

function androidSteps(ua: string): Step[] {
  if (/SamsungBrowser\//.test(ua)) {
    return [
      { icon: 'samsung-menu', title: 'Tap the menu', detail: 'It’s at the bottom right.' },
      { icon: 'android-add', title: 'Tap “Add page to”', detail: 'Then choose “Home screen”.' },
      { icon: 'confirm', title: 'Tap “Add”' },
    ];
  }
  if (/Firefox\//.test(ua)) {
    return [
      { icon: 'android-menu', title: 'Tap the menu', detail: 'It’s next to the address bar.' },
      {
        icon: 'android-add',
        title: 'Tap “Add app to Home screen”',
        detail: 'It may be under “More”.',
      },
      { icon: 'confirm', title: 'Tap “Add”' },
    ];
  }

  const steps: Step[] = [];
  // Edge, Opera, and browsers built into other apps ("wv").
  if (!/Chrome\//.test(ua) || /; wv\)|EdgA\/|OPR\//.test(ua)) {
    steps.push({
      icon: 'chrome',
      title: 'Open this page in Chrome',
      detail: `Go to ${window.location.host}`,
    });
  }
  steps.push(
    { icon: 'android-menu', title: 'Tap the menu', detail: 'It’s at the top right of Chrome.' },
    {
      icon: 'android-add',
      title: 'Tap “Add to Home screen”',
      detail: 'It may be called “Install app”.',
    },
    { icon: 'confirm', title: 'Tap “Install”' }
  );
  return steps;
}

/** Null when there is nothing to show: already installed, or not a phone or tablet. */
function getSteps(): Step[] | null {
  if (typeof window === 'undefined' || isInstalled()) return null;
  const ua = navigator.userAgent;
  // iPads ask for desktop sites by default, which makes them look like a Mac.
  const isPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (isPad || /iPhone|iPod/.test(ua)) return iosSteps(ua, isPad);
  if (/Android/.test(ua)) return androidSteps(ua);
  return null;
}

/** Apple's share symbol: an arrow rising out of an open box. */
const IOS_SHARE =
  'M12 15V2.5M8 6.2l4-3.9 4 3.9M8.5 9H7a2 2 0 0 0-2 2v8.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V11a2 2 0 0 0-2-2h-1.5';

/** Material's "add to home screen" symbol, as in Chrome's menu. */
const ANDROID_ADD =
  'M18 1.01 8 1c-1.1 0-2 .9-2 2v3h2V5h10v14H8v-1H6v3c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-1.99-2-1.99zM10 15h2V8H5v2h3.59L3 15.59 4.41 17 10 11.41z';

const LUCIDE_ICONS = {
  more: Ellipsis,
  'android-menu': EllipsisVertical,
  'samsung-menu': Menu,
  add: SquarePlus,
  confirm: Check,
};

function StepGraphic({ icon }: { icon: StepIcon }) {
  const foreground = String(useThemeVars().foreground);

  if (icon === 'safari' || icon === 'chrome') {
    return <Image source={{ uri: LOGOS[icon] }} style={{ width: 36, height: 36 }} />;
  }
  if (icon === 'share') {
    return (
      <Svg width={34} height={34} viewBox="0 0 24 24" fill="none">
        <Path
          d={IOS_SHARE}
          stroke="#007AFF"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  if (icon === 'android-add') {
    return (
      <Svg width={30} height={30} viewBox="0 0 24 24">
        <Path d={ANDROID_ADD} fill={foreground} />
      </Svg>
    );
  }
  return <Icon as={LUCIDE_ICONS[icon]} className="size-8" />;
}

/**
 * Asks phone and tablet visitors to add the web app to their home screen, with the
 * steps for their browser. Can't be dismissed: the app is only usable on these devices
 * once it's opened from the home screen, where this never shows.
 */
export function InstallPrompt() {
  const [steps] = React.useState(getSteps);
  const [open, setOpen] = React.useState(steps !== null);
  const event = React.useSyncExternalStore(
    subscribe,
    () => installEvent,
    () => null
  );

  React.useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener('appinstalled', close);
    return () => window.removeEventListener('appinstalled', close);
  }, []);

  if (!steps) return null;

  async function install() {
    if (!event) return;
    // Each event can only be used once.
    setInstallEvent(null);
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'accepted') setOpen(false);
  }

  return (
    // No `onOpenChange`: tapping outside or pressing Escape must not close it.
    <Dialog open={open}>
      <DialogContent
        showCloseButton={false}
        // Otherwise the install button can open already focused, with a ring around it.
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="web:max-w-none h-[min(46rem,calc(100dvh-1rem))] w-[min(36rem,calc(100dvw-1rem))] gap-5 rounded-3xl sm:max-w-none">
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-evenly', gap: 24 }}
          showsVerticalScrollIndicator={false}>
          <DialogHeader className="items-center gap-3 pt-2">
            <Image
              source={{ uri: '/icon-192.png' }}
              style={{ width: 88, height: 88, borderRadius: 20 }}
            />
            <DialogTitle className="text-center text-3xl leading-tight">
              Add Gradiate to your Home Screen
            </DialogTitle>
          </DialogHeader>

          <View className="gap-5">
            {steps.map((step, index) => (
              <View key={step.title} className="flex-row items-center gap-4">
                <View className="bg-muted size-16 items-center justify-center rounded-2xl">
                  <StepGraphic icon={step.icon} />
                </View>
                <View className="flex-1 gap-0.5">
                  <Text className="text-lg leading-snug font-semibold">
                    {index + 1}. {step.title}
                  </Text>
                  {step.detail && (
                    <Text className="text-muted-foreground text-sm">{step.detail}</Text>
                  )}
                </View>
              </View>
            ))}
          </View>
        </ScrollView>

        {event && (
          <Button className="h-14 rounded-xl sm:h-14" onPress={() => void install()}>
            <Text className="text-lg font-semibold">Install now</Text>
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
