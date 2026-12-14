import { GlassView } from '@/components/ui/glass-card';
import { PinPromptDialog, usePrivacyLock } from '@/components/custom/pin-gate';
import { ScreenHeader } from '@/components/custom/screen-header';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Text } from '@/components/ui/text';
import { useAppSettings } from '@/lib/app-settings';
import { formatGrade } from '@/lib/grade-display';
import { getTranscript } from '@/lib/grades-api';
import {
  combineWithTranscript,
  defaultGpaType,
  getCurrentClasses,
  getMissingAssignments,
  periodStatus,
  projectGpa,
  shareSummary,
  type InsightClass,
} from '@/lib/insights';
import { useCurrentUser, useStore } from '@/lib/store';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  ListTodo,
  Lock,
  Plus,
  Share2,
  Target,
  Trash2,
} from 'lucide-react-native';
import * as React from 'react';
import { Alert, Pressable, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function Widget({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: any;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <GlassView className="gap-3 rounded-xl border border-panel-border bg-card p-4">
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <Icon as={icon} className="size-5 text-muted-foreground" />
          <Text className="text-lg font-semibold">{title}</Text>
        </View>
        {action}
      </View>
      {children}
    </GlassView>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <Text className="text-sm text-muted-foreground">{children}</Text>;
}

function GpaWidget({ classes }: { classes: InsightClass[] }) {
  const user = useCurrentUser();
  const [transcript, setTranscript] = React.useState<{ weighted: number | null; courses: number } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const weighted = React.useMemo(() => projectGpa(user, classes, defaultGpaType(user)), [user, classes]);
  const unweighted = React.useMemo(() => projectGpa(user, classes, 'unweighted'), [user, classes]);

  const loadTranscript = async () => {
    setLoading(true);
    try {
      const data = await getTranscript();
      const t = data?.transcriptData || {};
      let courses = 0;
      for (const [k, sem] of Object.entries<any>(t)) {
        if (['rank', 'quartile', 'Weighted GPA*', 'Unweighted GPA*'].includes(k)) continue;
        courses += Math.max(0, (sem?.data?.length || 1) - 1);
      }
      // `|| null` also discarded a legitimate 0.0.
      const weightedGpa = parseFloat(t['Weighted GPA*']);
      setTranscript({ weighted: Number.isFinite(weightedGpa) ? weightedGpa : null, courses });
    } catch (e: any) {
      Alert.alert('Could not load transcript', e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  };

  const changeUserData = useStore((s) => s.changeUserData);
  const [pickOpen, setPickOpen] = React.useState(false);
  const excluded = new Set(user?.gpaExcludedClasses || []);
  const toggleExcluded = (key: string) => {
    const next = new Set(excluded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    changeUserData('gpaExcludedClasses', [...next]);
  };

  const { locked } = usePrivacyLock();
  const [promptOpen, setPromptOpen] = React.useState(false);
  if (locked) {
    return (
      <Widget title="GPA" icon={GraduationCap}>
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-1 flex-row items-center gap-2">
            <Icon as={Lock} className="size-4 text-muted-foreground" />
            <Text className="flex-1 text-sm text-muted-foreground">Locked with your privacy PIN.</Text>
          </View>
          <Button size="sm" variant="outline" onPress={() => setPromptOpen(true)}>
            <Text>Unlock</Text>
          </Button>
        </View>
        <PinPromptDialog open={promptOpen} onOpenChange={setPromptOpen} />
      </Widget>
    );
  }

  const cumulative = transcript ? combineWithTranscript(transcript.weighted, transcript.courses, weighted) : null;

  return (
    <Widget
      title="GPA"
      icon={GraduationCap}
      action={
        classes.length > 0 ? (
          <Pressable onPress={() => setPickOpen(!pickOpen)} hitSlop={8} className="flex-row items-center gap-1">
            <Text className="text-xs text-muted-foreground">Classes</Text>
            <Icon as={pickOpen ? ChevronUp : ChevronDown} className="size-4 text-muted-foreground" />
          </Pressable>
        ) : undefined
      }>
      {pickOpen && (
        <View className="gap-1">
          <Text className="text-xs text-muted-foreground">Count in GPA — untick classes without high school credit.</Text>
          {classes.map((c) => {
            const on = !excluded.has(c.key);
            return (
              <Pressable key={c.key} onPress={() => toggleExcluded(c.key)} className="flex-row items-center gap-2 py-1">
                <View className={`h-5 w-5 items-center justify-center rounded border ${on ? 'border-primary bg-primary' : 'border-border'}`}>
                  {on && <Icon as={Check} className="size-3 text-primary-foreground" />}
                </View>
                <Text className="flex-1 text-sm" numberOfLines={1}>{c.name}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {!weighted ? (
        <Empty>Load your grades once to see a projection.</Empty>
      ) : (
        <>
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Text className="text-xs text-muted-foreground">Weighted</Text>
              <Text className="text-3xl font-bold">{weighted.gpa.toFixed(3)}</Text>
            </View>
            <View className="flex-1">
              <Text className="text-xs text-muted-foreground">Unweighted</Text>
              <Text className="text-3xl font-bold">{unweighted ? unweighted.gpa.toFixed(3) : '—'}</Text>
            </View>
          </View>
          {cumulative !== null ? (
            <Text className="text-sm">
              Cumulative if grades hold: <Text className="text-sm font-semibold">{cumulative.toFixed(4)}</Text>
              <Text className="text-sm text-muted-foreground"> (transcript {transcript?.weighted?.toFixed(4)})</Text>
            </Text>
          ) : (
            <Pressable onPress={loadTranscript} disabled={loading}>
              <Text className="text-sm text-muted-foreground">{loading ? 'Loading transcript…' : 'Show cumulative GPA →'}</Text>
            </Pressable>
          )}
          <Text className="text-xs text-muted-foreground">
            This term, if grades hold · {weighted.count} classes
          </Text>
        </>
      )}
    </Widget>
  );
}

function BellWidget() {
  const user = useCurrentUser();
  const router = useRouter();
  const changeUserData = useStore((s) => s.changeUserData);
  const [now, setNow] = React.useState(() => new Date());
  const schedules = user?.bellSchedules || [];
  const active = schedules.find((s) => s.name === user?.activeBellSchedule) || schedules[0];

  React.useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const status = active ? periodStatus(active, now) : null;

  return (
    <Widget title="Bell Schedule" icon={Bell}>
      {schedules.length === 0 ? (
        <>
          <Empty>No bell schedules yet.</Empty>
          <Button variant="outline" size="sm" onPress={() => router.push('/academics/bell-schedule' as any)}>
            <Text>Add a bell schedule</Text>
          </Button>
        </>
      ) : (
        <>
          {schedules.length > 1 && (
            <Select
              value={active ? { value: active.name, label: active.name } : undefined}
              onValueChange={(o) => o && changeUserData('activeBellSchedule', o.value)}>
              <SelectTrigger>
                <SelectValue placeholder="Schedule" className="text-sm text-foreground" />
              </SelectTrigger>
              <SelectContent>
                {schedules.map((s) => (
                  <SelectItem key={s.name} value={s.name} label={s.name} />
                ))}
              </SelectContent>
            </Select>
          )}
          {status?.current ? (
            <View className="gap-2">
              <Text className="text-2xl font-bold">{status.current.name}</Text>
              <Progress value={Math.round((status.progress || 0) * 100)} indicatorClassName="bg-primary" />
              <Text className="text-sm text-muted-foreground">
                {status.minutesLeft} min left
                {status.next ? ` · next: ${status.next.name} at ${status.next.startTime}` : ''}
              </Text>
            </View>
          ) : status?.next ? (
            <Text className="text-sm">
              <Text className="text-sm font-semibold">{status.next.name}</Text> starts in{' '}
              {status.minutesUntilNext} min ({status.next.startTime})
            </Text>
          ) : (
            <Empty>No more periods today.</Empty>
          )}
        </>
      )}
    </Widget>
  );
}

function ClassesWidget({ classes, term }: { classes: InsightClass[]; term: string }) {
  const user = useCurrentUser();
  const router = useRouter();
  const { numberDisplay } = useAppSettings();
  const goals = user?.goals || {};

  return (
    <Widget title="Classes" icon={Target}>
      {classes.length === 0 ? (
        <Empty>No stored grades yet. Open the Grades tab first.</Empty>
      ) : (
        <View>
          {classes.map((cls) => {
            const goal = goals[cls.key];
            const belowGoal = goal !== undefined && cls.average !== null && cls.average < goal;
            const atRisk = cls.average !== null && cls.average < 70;
            return (
              <Pressable
                key={cls.key}
                className="flex-row items-center gap-3 border-b border-border py-2 active:opacity-70"
                onPress={() =>
                  cls.average !== null &&
                  router.push({
                    pathname: '/grades/[id]',
                    params: { id: cls.course, name: cls.name, average: String(cls.average), term },
                  })
                }>
                <View className="min-w-0 flex-1">
                  <View className="flex-row items-center gap-1">
                    {atRisk && <Icon as={AlertTriangle} className="size-4 text-red-500" />}
                    <Text className="flex-1 font-medium" numberOfLines={1}>
                      {cls.name}
                    </Text>
                  </View>
                  <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                    {cls.course}
                  </Text>
                </View>
                {cls.delta !== null && (
                  <View className="flex-row items-center">
                    <Icon
                      as={cls.delta > 0 ? ArrowUp : ArrowDown}
                      className={`size-3 ${cls.delta > 0 ? 'text-green-600' : 'text-red-600'}`}
                    />
                    <Text className={`text-xs ${cls.delta > 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {Math.abs(cls.delta).toFixed(2)}
                    </Text>
                  </View>
                )}
                {goal !== undefined && (
                  <Text className={`text-xs ${belowGoal ? 'text-red-600' : 'text-muted-foreground'}`}>Goal {goal}</Text>
                )}
                <Text className="w-14 text-right font-semibold">{formatGrade(cls.average, numberDisplay)}</Text>
              </Pressable>
            );
          })}
          <Text className="pt-2 text-xs text-muted-foreground">Tap a class to set a goal or add notes.</Text>
        </View>
      )}
    </Widget>
  );
}

function MissingWidget({ classes }: { classes: InsightClass[] }) {
  const router = useRouter();
  const missing = React.useMemo(() => getMissingAssignments(classes), [classes]);
  return (
    <Widget
      title="Missing Work"
      icon={AlertTriangle}
      action={
        <Pressable onPress={() => router.push('/insights/missing' as any)}>
          <Text className="text-sm text-muted-foreground">View all</Text>
        </Pressable>
      }>
      {missing.length === 0 ? (
        <Empty>Nothing missing in stored grades.</Empty>
      ) : (
        <View className="gap-2">
          {missing.slice(0, 5).map((m) => (
            <View key={m.id} className="flex-row items-center justify-between gap-2">
              <View className="min-w-0 flex-1">
                <Text className="text-sm font-medium" numberOfLines={1}>
                  {m.name}
                </Text>
                <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                  {m.className} · {m.reason}
                </Text>
              </View>
              {m.gain !== null && <Text className="text-xs font-semibold text-green-600">+{m.gain.toFixed(2)}</Text>}
            </View>
          ))}
          {missing.length > 5 && <Text className="text-xs text-muted-foreground">+{missing.length - 5} more</Text>}
        </View>
      )}
    </Widget>
  );
}

function TodosWidget() {
  const user = useCurrentUser();
  const addTodo = useStore((s) => s.addTodo);
  const toggleTodoComplete = useStore((s) => s.toggleTodoComplete);
  const removeTodo = useStore((s) => s.removeTodo);
  const updateTodo = useStore((s) => s.updateTodo);
  const [title, setTitle] = React.useState('');
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState('');
  const saveEdit = () => {
    if (editingId && draft.trim()) updateTodo(editingId, { title: draft.trim() });
    setEditingId(null);
  };
  const todos = [...(user?.todos || [])].sort((a, b) => Number(a.completed) - Number(b.completed));

  const add = () => {
    if (!title.trim()) return;
    addTodo({ title: title.trim(), dueDate: null, completed: false });
    setTitle('');
  };

  return (
    <Widget title="To-Dos" icon={ListTodo}>
      <View className="flex-row gap-2">
        <Input value={title} onChangeText={setTitle} onSubmitEditing={add} placeholder="Add a to-do" className="h-9 flex-1" />
        <Button size="icon" className="h-9 w-9" onPress={add}>
          <Icon as={Plus} className="size-4 text-primary-foreground" />
        </Button>
      </View>
      {todos.length === 0 ? (
        <Empty>Nothing to do.</Empty>
      ) : (
        <View className="gap-1">
          {todos.map((t) => (
            <View key={t.id} className="flex-row items-center gap-2">
              <Pressable
                onPress={() => toggleTodoComplete(t.id)}
                className={`h-5 w-5 items-center justify-center rounded border ${t.completed ? 'border-primary bg-primary' : 'border-border'}`}>
                {t.completed && <Icon as={Check} className="size-3 text-primary-foreground" />}
              </Pressable>
              {editingId === t.id ? (
                <Input
                  value={draft}
                  onChangeText={setDraft}
                  onSubmitEditing={saveEdit}
                  onBlur={saveEdit}
                  autoFocus
                  className="h-8 flex-1"
                />
              ) : (
                <Pressable
                  className="flex-1"
                  onPress={() => {
                    setEditingId(t.id);
                    setDraft(t.title);
                  }}>
                  <Text
                    className={`text-sm ${t.completed ? 'text-muted-foreground line-through' : ''}`}
                    numberOfLines={2}>
                    {t.title}
                  </Text>
                </Pressable>
              )}
              <Button size="icon" variant="ghost" className="h-8 w-8" onPress={() => removeTodo(t.id)}>
                <Icon as={Trash2} className="size-4 text-muted-foreground" />
              </Button>
            </View>
          ))}
        </View>
      )}
    </Widget>
  );
}

// ---- Countdown ------------------------------------------------------------

const DAY = 86400000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY);
const nthWeekday = (y: number, m: number, wd: number, n: number) => {
  const first = new Date(y, m, 1);
  return new Date(y, m, 1 + ((wd - first.getDay() + 7) % 7) + (n - 1) * 7);
};

/** "12/18" or "12/18/2026" → the next such date (this year or next). */
function parseMonthDay(s: string, today: Date): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(s.trim());
  if (!m) return null;
  let y = m[3] ? parseInt(m[3]) : today.getFullYear();
  if (y < 100) y += 2000;
  let d = new Date(y, parseInt(m[1]) - 1, parseInt(m[2]));
  if (isNaN(d.getTime())) return null;
  if (!m[3] && daysBetween(today, d) < 0) d = new Date(y + 1, d.getMonth(), d.getDate());
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const newId = () => Math.random().toString(36).slice(2, 10);

/** Days to the weekend plus the next few holidays and the student's own dates. */
function CountdownWidget() {
  const user = useCurrentUser();
  const changeUserData = useStore((s) => s.changeUserData);
  const [adding, setAdding] = React.useState(false);
  const [name, setName] = React.useState('');
  const [date, setDate] = React.useState('');
  const today = new Date();
  const custom = user?.countdowns || [];

  const dow = today.getDay();
  const weekend =
    dow === 0 || dow === 6 ? "It's the weekend" : dow === 5 ? 'Weekend starts after school' : `${6 - dow} days until the weekend`;

  const builtIn = [today.getFullYear(), today.getFullYear() + 1].flatMap((y) => [
    { id: `thanks-${y}`, name: 'Thanksgiving', date: nthWeekday(y, 10, 4, 4), custom: false },
    { id: `xmas-${y}`, name: 'Christmas', date: new Date(y, 11, 25), custom: false },
    { id: `ny-${y}`, name: "New Year's Day", date: new Date(y, 0, 1), custom: false },
  ]);
  const mine = custom
    .map((c) => {
      const [y, m, d] = c.date.split('-').map(Number);
      return { id: c.id, name: c.name, date: new Date(y, m - 1, d), custom: true };
    })
    .filter((c) => !isNaN(c.date.getTime()));
  const upcoming = [...mine, ...builtIn]
    .map((e) => ({ ...e, days: daysBetween(today, e.date) }))
    .filter((e) => e.days >= 0)
    .sort((a, b) => a.days - b.days)
    .slice(0, 3);

  const add = () => {
    const iso = parseMonthDay(date, today);
    if (!name.trim() || !iso) {
      Alert.alert('Check the date', 'Use month/day, like 12/18.');
      return;
    }
    changeUserData('countdowns', [...custom, { id: newId(), name: name.trim(), date: iso }]);
    setName('');
    setDate('');
    setAdding(false);
  };

  return (
    <Widget
      title="Countdown"
      icon={CalendarClock}
      action={
        <Pressable onPress={() => setAdding(!adding)} hitSlop={8}>
          <Icon as={adding ? ChevronUp : Plus} className="size-5 text-muted-foreground" />
        </Pressable>
      }>
      <Text className="text-2xl font-bold">{weekend}</Text>
      {adding && (
        <View className="flex-row gap-2">
          <Input value={name} onChangeText={setName} placeholder="Winter break" className="h-9 flex-1" />
          <Input value={date} onChangeText={setDate} placeholder="12/18" className="h-9 w-20" keyboardType="numbers-and-punctuation" />
          <Button size="icon" className="h-9 w-9" onPress={add}>
            <Icon as={Check} className="size-4 text-primary-foreground" />
          </Button>
        </View>
      )}
      {upcoming.map((e) => (
        <Pressable
          key={e.id}
          className="flex-row items-center justify-between"
          onLongPress={() =>
            e.custom &&
            Alert.alert('Remove countdown?', e.name, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Remove', style: 'destructive', onPress: () => changeUserData('countdowns', custom.filter((c) => c.id !== e.id)) },
            ])
          }>
          <Text className="flex-1 text-sm" numberOfLines={1}>{e.name}</Text>
          <Text className="text-sm text-muted-foreground">
            {e.days === 0 ? 'Today' : e.days === 1 ? 'Tomorrow' : `${e.days} days`}
          </Text>
        </Pressable>
      ))}
    </Widget>
  );
}

export default function OverviewScreen() {
  const insets = useSafeAreaInsets();
  const user = useCurrentUser();
  const { locked } = usePrivacyLock();
  const { term, loadedAt, classes } = React.useMemo(() => getCurrentClasses(user), [user]);

  const share = (hideNumbers: boolean) => {
    const gpa = locked ? null : (projectGpa(user, classes)?.gpa ?? null);
    Share.share({ message: shareSummary(classes, { hideNumbers, gpa }) }).catch(() => {});
  };

  const promptShare = () =>
    Alert.alert('Share grades', 'Include exact numbers, or letter grades only?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Letters only', onPress: () => share(true) },
      { text: 'Numbers', onPress: () => share(false) },
    ]);

  return (
    <View className="flex-1 bg-screen">
      <ScreenHeader
        title="Dashboard"
        right={
          classes.length > 0 ? (
            <Button variant="ghost" size="icon" className="rounded-full" onPress={promptShare}>
              <Icon as={Share2} className="size-5 text-foreground" />
            </Button>
          ) : undefined
        }
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 0, paddingBottom: insets.bottom + 24, gap: 12 }}>
        {loadedAt && (
          <Text className="text-xs text-muted-foreground">
            {term} · last updated {new Date(loadedAt).toLocaleString()}
          </Text>
        )}
        <GpaWidget classes={classes} />
        <CountdownWidget />
        <BellWidget />
        <ClassesWidget classes={classes} term={term} />
        <MissingWidget classes={classes} />
        <TodosWidget />
      </ScrollView>
    </View>
  );
}
