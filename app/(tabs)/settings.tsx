import { GlassView } from '@/components/ui/glass-card';
import { GradesItem } from '~/components/custom/grades-item';
import { ColorThemePicker } from '~/components/custom/color-theme-picker';
import { PrivacyPinSettings } from '~/components/custom/pin-gate';
import {
  ChoiceTabs,
  SettingRow,
  SettingsCard,
  SwatchGrid,
  WallpaperSwatch,
} from '~/components/custom/settings-ui';
import { WallpaperProcessor } from '~/components/custom/wallpaper-processor';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '~/components/ui/alert-dialog';
import { Avatar, AvatarFallback, AvatarImage } from '~/components/ui/avatar';
import { Button } from '~/components/ui/button';
import { Icon } from '~/components/ui/icon';
import { Input } from '~/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select';
import { Slider } from '~/components/ui/slider';
import { Switch } from '~/components/ui/switch';
import { Text } from '~/components/ui/text';
import { useAppSettings, type GradesView, type NumberDisplay } from '~/lib/app-settings';
import { buildBackup, restoreBackup } from '~/lib/backup';
import { APP_NAME, PLATFORM_MAPPING } from '~/lib/constants';
import { useIsGlass } from '~/lib/glass';
import { syncMissingTodos } from '~/lib/grade-alerts';
import { describeGradeCheckLog, readGradeCheckLog } from '~/lib/grade-check-log';
import { canRenderGradeImage } from '~/lib/grade-notification-image';
import { sendTestGradeNotification } from '~/lib/grades-notifications-task';
import { accountKey, homePath, useCurrentUser, useStore } from '~/lib/store';
import { type ThemeMode } from '~/lib/theme-mode-storage';
import { useColorScheme } from '~/lib/useColorScheme';
import { LargeTitleSpace, TopBar } from '@/components/custom/collapsing-header';
import { useCollapseOnScroll } from '@/lib/collapse-on-scroll';
import { cn } from '~/lib/utils';
import {
  deleteWallpaper,
  saveWallpaper,
  useSavedWallpaper,
  type SavedWallpaper,
} from '~/lib/wallpaper';
import { DEFAULT_WALLPAPER, WALLPAPER_PRESETS } from '~/lib/wallpaper-presets';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import {
  Archive,
  ArrowUpRight,
  Bell,
  Camera,
  Check,
  Database,
  Heart,
  ImagePlus,
  LayoutGrid,
  Lock,
  LogOut,
  Moon,
  Palette,
  SlidersHorizontal,
  SmartphoneIcon,
  Sparkles,
  Sun,
  UserPlus,
} from 'lucide-react-native';
import * as React from 'react';
import { Alert, Image, Linking, Platform, Pressable, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Which cards are open is remembered between visits.
const OPEN_SECTIONS_KEY = 'gradiate-settings-open';

const GRADES_VIEW_OPTIONS: { value: GradesView; label: string }[] = [
  { value: 'list', label: 'List' },
  { value: 'card', label: 'Cards' },
];

const NUMBER_DISPLAY_OPTIONS: { value: NumberDisplay; label: string }[] = [
  { value: 'decimal', label: 'Decimal (96.6)' },
  { value: 'rounded', label: 'Rounded (97)' },
  { value: 'letter', label: 'Letter (A)' },
  { value: 'letter+', label: 'Letter+ (A+)' },
];

const DEFAULT_PAGE_OPTIONS: { value: 'dashboard' | 'grades'; label: string }[] = [
  { value: 'dashboard', label: 'Dashboard' },
  { value: 'grades', label: 'Grades' },
];

function getInitials(name: string) {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const words = trimmed.split(/\s+/);
  return (words[0][0] + (words[1]?.[0] ?? '')).toUpperCase();
}

/** A row whose control is a dropdown. */
function SelectRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const selected = options.find((o) => o.value === value) ?? options[0];
  return (
    <SettingRow label={label}>
      <Select value={selected} onValueChange={(option) => option && onChange(option.value as T)}>
        <SelectTrigger className="w-40">
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent className="w-40">
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value} label={o.label} />
          ))}
        </SelectContent>
      </Select>
    </SettingRow>
  );
}

/** A row whose control is a switch. */
function SwitchRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <SettingRow label={label} onPress={() => onChange(!checked)}>
      <Switch checked={checked} onCheckedChange={onChange} accessibilityLabel={label} />
    </SettingRow>
  );
}

/** Background dim (%). Saved once the thumb rests: each save rewrites the whole store. */
function DimSlider() {
  const saved = useCurrentUser()?.wallpaperDim ?? 20;
  const changeUserData = useStore((s) => s.changeUserData);
  // The value being dragged to, until it is saved.
  const [draft, setDraft] = React.useState<number | null>(null);
  const value = draft ?? saved;

  React.useEffect(() => {
    if (draft === null) return;
    const timer = setTimeout(() => {
      changeUserData('wallpaperDim', draft);
      setDraft(null);
    }, 150);
    return () => clearTimeout(timer);
  }, [draft, changeUserData]);

  return (
    <View className="gap-2">
      <View className="flex-row justify-between">
        <Text className="text-sm font-medium">Background dim</Text>
        <Text className="text-sm text-muted-foreground">{value}%</Text>
      </View>
      <Slider min={0} max={90} step={1} value={[value]} onValueChange={([v]) => setDraft(v)} />
    </View>
  );
}

/** The wallpaper grid, with the user's own image as the last choice. */
function WallpaperPicker() {
  const user = useCurrentUser();
  const changeUserData = useStore((s) => s.changeUserData);
  const saved = useSavedWallpaper(user);
  // The picked image while it is being processed.
  const [picked, setPicked] = React.useState<string | null>(null);
  if (!user) return null;

  const choice = user.wallpaperPreset ?? DEFAULT_WALLPAPER;
  const hasWallpaper = !!user.wallpaperVersion;
  const busy = picked !== null;

  const pickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.6,
        base64: true,
      });
      const base64 = result.canceled ? null : result.assets[0]?.base64;
      if (base64) setPicked(base64);
    } catch (e) {
      Alert.alert('Could not open that image', e instanceof Error ? e.message : String(e));
    }
  };

  const fail = (message: string) => {
    setPicked(null);
    Alert.alert('Could not save wallpaper', message);
  };

  const save = async (wallpaper: SavedWallpaper) => {
    try {
      const version = await saveWallpaper(user, wallpaper);
      changeUserData('wallpaperSeed', wallpaper.seed);
      changeUserData('wallpaperVersion', version);
      changeUserData('wallpaperPreset', 'custom');
      setPicked(null);
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    }
  };

  const remove = async () => {
    // A failed delete leaves an unused image behind; clearing the version still hides it.
    await deleteWallpaper(user).catch(() => {});
    changeUserData('wallpaperVersion', 0);
    changeUserData('wallpaperSeed', '');
    if (choice === 'custom') changeUserData('wallpaperPreset', DEFAULT_WALLPAPER);
  };

  return (
    <View className={cn('gap-2', choice === 'theme' && 'opacity-60')}>
      <Text className="text-sm font-medium">Wallpaper</Text>
      <SwatchGrid>
        {WALLPAPER_PRESETS.map((preset) => (
          <WallpaperSwatch
            key={preset.id}
            label={preset.name}
            preset={preset}
            selected={choice === preset.id}
            onPress={() => changeUserData('wallpaperPreset', preset.id)}
          />
        ))}
        <WallpaperSwatch
          label={busy ? 'Saving…' : hasWallpaper ? 'Your image' : 'Upload'}
          selected={choice === 'custom' && hasWallpaper}
          disabled={busy}
          onPress={() => {
            if (hasWallpaper && choice !== 'custom') changeUserData('wallpaperPreset', 'custom');
            else void pickImage();
          }}>
          {hasWallpaper ? (
            saved && (
              <Image
                source={{ uri: saved.preview }}
                resizeMode="cover"
                style={{ width: '100%', height: '100%' }}
              />
            )
          ) : (
            <View className="h-full items-center justify-center bg-muted">
              <Icon as={ImagePlus} className="size-6 text-muted-foreground" />
            </View>
          )}
        </WallpaperSwatch>
      </SwatchGrid>
      {hasWallpaper && (
        <View className="flex-row gap-2">
          <Button variant="outline" size="sm" disabled={busy} onPress={() => void pickImage()}>
            <Text>Change image</Text>
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onPress={() => void remove()}>
            <Text>Remove image</Text>
          </Button>
        </View>
      )}
      {picked && (
        <WallpaperProcessor base64={picked} onDone={(w) => void save(w)} onError={fail} />
      )}
    </View>
  );
}

function SponsorLink({ url, label }: { url: string; label: string }) {
  return (
    <Pressable
      onPress={() => void Linking.openURL(url)}
      accessibilityRole="link"
      className="flex-row items-center gap-1 self-start active:opacity-80">
      <Text className="text-sm text-primary underline">{label}</Text>
      <Icon as={ArrowUpRight} className="size-3.5 text-primary" />
    </Pressable>
  );
}

function Credits() {
  return (
    <>
      <Text className="text-sm text-muted-foreground">
        {APP_NAME} is built by{' '}
        <Text
          className="text-sm text-muted-foreground underline"
          onPress={() => void Linking.openURL('https://github.com/ruskcoder')}>
          @ruskcoder
        </Text>
        , with support from our partners.
      </Text>
      <View className="gap-2">
        <Text className="text-xs font-semibold uppercase tracking-wider text-[#5b6472] dark:text-[#c3cad4]">
          Platinum Sponsor
        </Text>
        <View className="gap-4 rounded-2xl border border-border p-4">
          <View className="rounded-xl bg-white px-6 py-5">
            <Image
              source={require('~/assets/images/sponsors/remedy-roofing.png')}
              accessibilityLabel="Remedy Roofing logo"
              resizeMode="contain"
              style={{ width: '100%', height: undefined, aspectRatio: 1200 / 280 }}
            />
          </View>
          <View>
            <Text className="text-lg font-semibold">Remedy Roofing</Text>
            <Text className="text-sm text-muted-foreground">
              Residential and commercial roofing and Jellyfish Lighting across Texas since 2005.
            </Text>
            <SponsorLink url="https://remedyroofing.com/" label="remedyroofing.com" />
          </View>
        </View>
      </View>
      <View className="gap-2">
        <Text className="text-xs font-semibold uppercase tracking-wider text-[#8a5a2b] dark:text-[#e8b98a]">
          Bronze Sponsor
        </Text>
        <View className="flex-row items-center gap-3 rounded-2xl border border-border px-4 py-3">
          <View className="h-14 w-16 rounded-md bg-white p-1">
            <Image
              source={require('~/assets/images/sponsors/aspen-tennis-academy.png')}
              accessibilityLabel="Aspen Tennis Academy logo"
              resizeMode="contain"
              style={{ width: '100%', height: '100%' }}
            />
          </View>
          <View className="flex-1">
            <Text className="font-medium">Aspen Tennis Academy</Text>
            <Text className="text-sm text-muted-foreground">
              Tennis classes in Fulshear, Texas!
            </Text>
            <SponsorLink
              url="https://www.aspentennisacademy.com/"
              label="aspentennisacademy.com"
            />
          </View>
        </View>
      </View>
    </>
  );
}

// ── Screen ─────────────────────────────────────────────────────────────────────

type Confirmation = 'glass' | 'history' | 'wipe' | 'signOut';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { scrollY, scrollProps } = useCollapseOnScroll();
  const { setColorScheme, isDarkColorScheme } = useColorScheme();
  const {
    tabBarIndicatorEnabled,
    setTabBarIndicatorEnabled,
    gradesView,
    setGradesView,
    hideColors,
    setHideColors,
    animationsEnabled,
    setAnimationsEnabled,
    notificationsEnabled,
    setNotificationsEnabled,
    gradeImageNotifications,
    setGradeImageNotifications,
    numberDisplay,
    setNumberDisplay,
  } = useAppSettings();

  const [openSections, setOpenSections] = React.useState<Record<string, boolean>>({
    appearance: true,
  });
  React.useEffect(() => {
    AsyncStorage.getItem(OPEN_SECTIONS_KEY)
      .then((raw) => raw && setOpenSections(JSON.parse(raw)))
      .catch(() => {});
  }, []);
  const section = (id: string) => ({
    open: !!openSections[id],
    onOpenChange: (open: boolean) => {
      const next = { ...openSections, [id]: open };
      setOpenSections(next);
      AsyncStorage.setItem(OPEN_SECTIONS_KEY, JSON.stringify(next)).catch(() => {});
    },
  });

  const [confirming, setConfirming] = React.useState<Confirmation | null>(null);
  const confirmProps = (id: Confirmation) => ({
    open: confirming === id,
    onOpenChange: (open: boolean) => setConfirming(open ? id : null),
  });

  const [sendingTest, setSendingTest] = React.useState(false);

  /** The image is drawn by a native module, so a build made before it shipped
   *  (or any non-Android device) silently falls back to a text notification.
   *  Say so when the switch is turned on rather than letting it look broken. */
  function toggleGradeImage(value: boolean) {
    setGradeImageNotifications(value);
    if (value && !canRenderGradeImage()) {
      Alert.alert(
        'Not available on this build',
        'Grade images need the Android build that includes them. Notifications will stay text-only until then.'
      );
    }
  }

  async function sendTestNotification() {
    if (sendingTest) return;
    setSendingTest(true);
    try {
      await sendTestGradeNotification(gradeImageNotifications);
    } catch (e) {
      Alert.alert('Could not send', e instanceof Error ? e.message : String(e));
    } finally {
      setSendingTest(false);
    }
  }

  /** Background checks run headless and leave no trace when nothing changed, so
   *  this is the only on-device way to see whether pushes and hourly runs are
   *  actually happening. */
  async function showCheckHistory() {
    const entries = await readGradeCheckLog();
    Alert.alert(
      'Background checks',
      entries.length
        ? describeGradeCheckLog(entries.slice(0, 12))
        : 'Nothing recorded yet. Pushes and hourly checks appear here once they run.'
    );
  }

  /** OEM battery management (Samsung's especially) is the most common reason a
   *  background check never gets to run, and only the user can lift it. */
  function openBatterySettings() {
    Alert.alert(
      'Allow background activity',
      'For reliable grade notifications, open App info → Battery and choose Unrestricted.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open settings', onPress: () => void Linking.openSettings() },
      ]
    );
  }

  const user = useCurrentUser();
  const isGlass = useIsGlass();
  const removeUser = useStore((s) => s.removeUser);
  const changeUserData = useStore((s) => s.changeUserData);
  const currentUserIndex = useStore((s) => s.currentUserIndex);
  const users = useStore((s) => s.users);

  function switchToAccount(index: number) {
    if (index === currentUserIndex) return;
    useStore.getState().switchUser(index);
    // The tabs remount for the new account (see (tabs)/_layout.tsx); land on its start screen.
    router.replace(homePath() as any);
  }

  function toggleAutoTodo(value: boolean) {
    changeUserData('autoTodoFromMissing', value);
    if (value) syncMissingTodos();
  }

  async function exportBackup() {
    if (!user) return;
    try {
      await Share.share({ title: 'Gradiate backup', message: buildBackup(user) });
    } catch (e) {
      Alert.alert('Could not export', e instanceof Error ? e.message : String(e));
    }
  }

  async function copyBackup() {
    if (!user) return;
    await Clipboard.setStringAsync(buildBackup(user));
    Alert.alert('Backup copied', 'Paste it somewhere safe, like a note or an email to yourself. Passwords are not included.');
  }

  async function restoreFromClipboard() {
    const text = await Clipboard.getStringAsync();
    if (!text) {
      Alert.alert('Clipboard is empty', 'Copy a backup first, then try again.');
      return;
    }
    Alert.alert(
      'Restore backup?',
      'Settings, to-dos, goals, notes and bell schedules will be replaced. Grade history is merged.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          onPress: () => {
            try {
              Alert.alert('Backup restored', restoreBackup(text));
            } catch (e) {
              Alert.alert('Could not restore', e instanceof Error ? e.message : String(e));
            }
          },
        },
      ]
    );
  }

  async function wipeDevice() {
    const state = useStore.getState();
    // removeUser also deletes each account's keystore credentials.
    for (let i = state.users.length - 1; i >= 0; i--) useStore.getState().removeUser(i);
    useStore.getState().setCurrentUserIndex(-1);
    await AsyncStorage.clear();
    router.replace('/login');
  }

  const [editOpen, setEditOpen] = React.useState(false);
  const [editName, setEditName] = React.useState('');
  const [editAvatar, setEditAvatar] = React.useState('');

  function openEditProfile() {
    setEditName(user?.name ?? '');
    setEditAvatar(user?.avatar ?? '');
    setEditOpen(true);
  }

  async function pickAvatar() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission required', 'Allow photo library access to choose a picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      setEditAvatar(result.assets[0].uri);
    }
  }

  function saveProfile() {
    changeUserData('name', editName.trim());
    changeUserData('avatar', editAvatar);
    setEditOpen(false);
  }

  // Theme mode lives on the user (like web's `changeUserData('theme', …)`);
  // the root layout re-applies it whenever it changes, but we also flip it
  // immediately here for instant feedback.
  const themeMode: ThemeMode = user?.theme ?? 'light';

  function setMode(mode: ThemeMode) {
    changeUserData('theme', mode);
    setColorScheme(mode);
  }

  function chooseInterface(style: 'classic' | 'glass') {
    if (style === 'glass' && themeMode !== 'dark') {
      // "System" may already be showing dark; only ask when the look would change.
      if (!isDarkColorScheme) {
        setConfirming('glass');
        return;
      }
      setMode('dark');
    }
    changeUserData('uiStyle', style);
  }

  const colorsFromWallpaper =
    isGlass && (user?.wallpaperPreset ?? DEFAULT_WALLPAPER) !== 'theme';

  const displayName = user?.name || user?.username || 'Guest';
  const subtitle = user
    ? user.district || PLATFORM_MAPPING[user.platform] || user.username
    : 'Not signed in';

  return (
    <View className="flex-1 bg-screen">
      <TopBar title="Settings" scrollY={scrollY} />
      <ScrollView
        {...scrollProps}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingBottom: insets.bottom + 96, gap: 16 }}
        className="flex-1 px-4">
        {/* The negative margin offsets the gap between cards. */}
        <LargeTitleSpace className="-mb-4" />
        {/* Profile */}
        <GlassView className="gap-4 rounded-3xl border border-panel-border bg-card p-5">
          <View className="flex-row items-center gap-4">
            <Avatar alt="User avatar" className="h-16 w-16">
              {user?.avatar ? (
                <AvatarImage
                  source={typeof user.avatar === 'string' ? { uri: user.avatar } : user.avatar}
                />
              ) : null}
              <AvatarFallback>
                <Text className="text-xl font-semibold">{getInitials(displayName)}</Text>
              </AvatarFallback>
            </Avatar>
            <View className="flex-1">
              <Text className="text-xl font-bold" numberOfLines={1}>
                {displayName}
              </Text>
              <Text className="text-sm text-muted-foreground" numberOfLines={1}>
                {subtitle}
              </Text>
            </View>
          </View>
          <View className="flex-row gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 shrink px-1"
              onPress={openEditProfile}>
              <Text>Edit profile</Text>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1 shrink px-1"
              onPress={() => router.push('/account' as any)}>
              <Text>Account details</Text>
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="w-9 px-0"
              accessibilityLabel="Sign out"
              onPress={() => setConfirming('signOut')}>
              <Icon as={LogOut} className="size-4 text-white" />
            </Button>
          </View>
        </GlassView>

        {/* Accounts */}
        <GlassView className="overflow-hidden rounded-3xl border border-panel-border bg-card py-2">
          {users.length > 1 &&
            users.map((account, index) => {
              const name = account.name || account.username;
              const selected = index === currentUserIndex;
              return (
                <Pressable
                  key={accountKey(account)}
                  onPress={() => switchToAccount(index)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  className="flex-row items-center gap-3 px-5 py-3 active:bg-accent/40">
                  <Avatar alt={`${name} avatar`} className="h-8 w-8">
                    {account.avatar ? <AvatarImage source={{ uri: account.avatar }} /> : null}
                    <AvatarFallback>
                      <Text className="text-xs font-semibold">{getInitials(name)}</Text>
                    </AvatarFallback>
                  </Avatar>
                  <View className="flex-1">
                    <Text className="font-medium" numberOfLines={1}>
                      {name}
                    </Text>
                    <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                      {account.district || PLATFORM_MAPPING[account.platform] || account.username}
                    </Text>
                  </View>
                  {selected && <Icon as={Check} className="size-5 text-primary" />}
                </Pressable>
              );
            })}
          <Pressable
            onPress={() => router.push('/login')}
            accessibilityRole="button"
            className="flex-row items-center gap-3 px-5 py-3 active:bg-accent/40">
            <View className="size-8 items-center justify-center">
              <Icon as={UserPlus} className="size-5 text-primary" />
            </View>
            <Text className="flex-1 font-medium">Add account</Text>
          </Pressable>
        </GlassView>

        <SettingsCard
          title="Appearance"
          icon={Palette}
          iconClass="text-violet-500"
          {...section('appearance')}>
          <View className="gap-4">
            <ChoiceTabs
              value={isGlass ? 'glass' : 'classic'}
              onChange={chooseInterface}
              options={[
                {
                  value: 'classic',
                  label: 'Classic',
                  icon: LayoutGrid,
                  iconClass: 'text-blue-500',
                },
                { value: 'glass', label: 'Blur', icon: Sparkles, iconClass: 'text-fuchsia-500' },
              ]}
            />
            {/* Blur is dark only. */}
            <ChoiceTabs
              value={isGlass ? 'dark' : themeMode}
              onChange={setMode}
              options={[
                {
                  value: 'light',
                  label: 'Light',
                  icon: Sun,
                  iconClass: 'text-orange-500',
                  disabled: isGlass,
                },
                { value: 'dark', label: 'Dark', icon: Moon, iconClass: 'text-indigo-500' },
                {
                  value: 'system',
                  label: 'System',
                  icon: SmartphoneIcon,
                  iconClass: 'text-slate-500',
                  disabled: isGlass,
                },
              ]}
            />
          </View>

          {isGlass && <WallpaperPicker />}
          <View className={cn('gap-2', colorsFromWallpaper && 'opacity-60')}>
            <Text className="text-sm font-medium">Color theme</Text>
            <ColorThemePicker />
          </View>
          {isGlass && <DimSlider />}

          <View className="gap-3">
            <SelectRow
              label="Grades view"
              value={gradesView}
              options={GRADES_VIEW_OPTIONS}
              onChange={setGradesView}
            />
            <SelectRow
              label="Number display"
              value={numberDisplay}
              options={NUMBER_DISPLAY_OPTIONS}
              onChange={setNumberDisplay}
            />
            <SwitchRow label="Hide grade colors" checked={hideColors} onChange={setHideColors} />
            <SwitchRow
              label="Tab bar indicator"
              checked={tabBarIndicatorEnabled}
              onChange={setTabBarIndicatorEnabled}
            />
          </View>

          <View style={gradesView === 'card' ? { width: '60%' } : undefined}>
            <GradesItem
              courseName="Preview Course"
              id="MATH101"
              grade={92}
              variant={gradesView}
              hideColors={hideColors}
              numberDisplay={numberDisplay}
            />
          </View>
        </SettingsCard>

        <SettingsCard
          title="General"
          icon={SlidersHorizontal}
          iconClass="text-slate-500"
          {...section('general')}>
          <View className="gap-3">
            <SelectRow
              label="Default page"
              value={user?.defaultPage ?? 'grades'}
              options={DEFAULT_PAGE_OPTIONS}
              onChange={(value) => changeUserData('defaultPage', value)}
            />
            <SwitchRow
              label="Animations"
              checked={animationsEnabled}
              onChange={setAnimationsEnabled}
            />
          </View>
        </SettingsCard>

        <SettingsCard
          title="Alerts"
          icon={Bell}
          iconClass="text-amber-500"
          {...section('alerts')}>
          <View className="gap-3">
            <SwitchRow
              label="Grade change alerts"
              checked={user?.changeAlerts !== false}
              onChange={(value) => changeUserData('changeAlerts', value)}
            />
            {/* Native only: there are no background tasks on web. */}
            {Platform.OS !== 'web' && (
              <>
                <SwitchRow
                  label="Notifications"
                  checked={notificationsEnabled}
                  onChange={setNotificationsEnabled}
                />
                <SwitchRow
                  label="Grade in notification"
                  checked={gradeImageNotifications}
                  onChange={toggleGradeImage}
                />
              </>
            )}
            <SwitchRow
              label="Add missing work to todos"
              checked={!!user?.autoTodoFromMissing}
              onChange={toggleAutoTodo}
            />
          </View>
          {Platform.OS !== 'web' && (
            <View className="flex-row flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={sendingTest}
                onPress={() => void sendTestNotification()}>
                <Text>{sendingTest ? 'Sending…' : 'Send test notification'}</Text>
              </Button>
              <Button variant="outline" size="sm" onPress={() => void showCheckHistory()}>
                <Text>Background check history</Text>
              </Button>
              {Platform.OS === 'android' && (
                <Button variant="outline" size="sm" onPress={openBatterySettings}>
                  <Text>Allow background activity</Text>
                </Button>
              )}
            </View>
          )}
        </SettingsCard>

        <SettingsCard
          title="Privacy PIN"
          icon={Lock}
          iconClass="text-emerald-500"
          {...section('privacy')}>
          <PrivacyPinSettings />
        </SettingsCard>

        <SettingsCard
          title="Backup & Restore"
          icon={Archive}
          iconClass="text-sky-500"
          {...section('backup')}>
          <View className="flex-row flex-wrap gap-2">
            <Button variant="outline" onPress={() => void exportBackup()}>
              <Text>Export backup</Text>
            </Button>
            <Button variant="outline" onPress={() => void copyBackup()}>
              <Text>Copy backup</Text>
            </Button>
            <Button variant="outline" onPress={() => void restoreFromClipboard()}>
              <Text>Restore from clipboard</Text>
            </Button>
          </View>
        </SettingsCard>

        <SettingsCard
          title="Data Management"
          icon={Database}
          iconClass="text-red-500"
          {...section('data')}>
          <View className="flex-row flex-wrap gap-2">
            <Button variant="destructive" onPress={() => setConfirming('history')}>
              <Text>Clear Grades History</Text>
            </Button>
            <Button variant="destructive" onPress={() => setConfirming('wipe')}>
              <Text>Remove all data from this device</Text>
            </Button>
          </View>
        </SettingsCard>

        <SettingsCard
          title="Credits"
          icon={Heart}
          iconClass="text-pink-500"
          {...section('credits')}>
          <Credits />
        </SettingsCard>

        <Text className="text-center text-xs text-muted-foreground">Version 2.0.0</Text>
      </ScrollView>

      <AlertDialog open={editOpen} onOpenChange={setEditOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Edit Profile</AlertDialogTitle>
            <AlertDialogDescription>
              Update your name and profile picture.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <View className="items-center gap-3">
            <Pressable onPress={pickAvatar} className="active:opacity-70">
              <Avatar alt="Selected avatar" className="h-20 w-20">
                {editAvatar ? (
                  <AvatarImage
                    source={typeof editAvatar === 'string' ? { uri: editAvatar } : editAvatar}
                  />
                ) : null}
                <AvatarFallback>
                  <Text className="text-2xl font-semibold">
                    {getInitials(editName || displayName)}
                  </Text>
                </AvatarFallback>
              </Avatar>
              <View className="absolute bottom-0 right-0 h-7 w-7 items-center justify-center rounded-full border-2 border-card bg-primary">
                <Icon as={Camera} className="size-3.5 text-primary-foreground" />
              </View>
            </Pressable>

            <Input
              value={editName}
              onChangeText={setEditName}
              placeholder="Your name"
              className="w-full"
              autoCapitalize="words"
            />
          </View>

          <AlertDialogFooter>
            <AlertDialogCancel>
              <Text>Cancel</Text>
            </AlertDialogCancel>
            <AlertDialogAction onPress={saveProfile}>
              <Text>Save</Text>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog {...confirmProps('glass')}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Blur needs dark mode</AlertDialogTitle>
            <AlertDialogDescription>
              The blur interface only works in dark mode. Switch to dark mode to use it?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Text>Cancel</Text>
            </AlertDialogCancel>
            <AlertDialogAction
              onPress={() => {
                setMode('dark');
                changeUserData('uiStyle', 'glass');
              }}>
              <Text>Use dark mode</Text>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog {...confirmProps('history')}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear Grades History?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete all stored grades history. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Text>Cancel</Text>
            </AlertDialogCancel>
            <AlertDialogAction onPress={() => useStore.getState().clearGradesStore()}>
              <Text>Clear</Text>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog {...confirmProps('wipe')}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove all data from this device?</AlertDialogTitle>
            <AlertDialogDescription>
              Signs out every account and deletes saved passwords, grade history, todos and settings
              stored on this device. Export a backup first if you want to keep them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Text>Cancel</Text>
            </AlertDialogCancel>
            <AlertDialogAction onPress={() => void wipeDevice()}>
              <Text>Remove everything</Text>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog {...confirmProps('signOut')}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out of {displayName}?</AlertDialogTitle>
            <AlertDialogDescription>
              {users.length > 1
                ? "This account's saved password and data are removed from this device. Your other accounts stay signed in."
                : "You'll need to sign in again to access your account."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Text>Cancel</Text>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onPress={() => {
                if (currentUserIndex >= 0) removeUser(currentUserIndex);
                const next = useStore.getState().currentUser();
                router.replace((next ? homePath(next) : '/login') as any);
              }}>
              <Text>Sign Out</Text>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </View>
  );
}
