import { Button } from '@/components/ui/button';
import { GradesItem } from '@/components/custom/grades-item';
import { ReorderableList } from '@/components/custom/reorderable-list';
import { ScreenHeader } from '@/components/custom/screen-header';
import { RevealView } from '@/components/custom/reveal-view';
import { Icon } from '@/components/ui/icon';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { flatForest, pathToLabel, barsForPath, pathForTab, type TermNode } from '@/lib/term-tree';
import { Text } from '@/components/ui/text';
import { useAppSettings } from '@/lib/app-settings';
import { applyCourseOrder, getCourseOrder, setCourseOrder } from '@/lib/course-order-storage';
import { getClasses } from '@/lib/grades-api';
import { getInitialTerm, getStoredGradesView, isStoredAllInOne, getTermList, getTermTree, reconstructAllInOneClassesFromHistory } from '@/lib/grades-store';
import { useCurrentUser, useStore } from '@/lib/store';
import { TOOL_TITLES } from '@/lib/tool-types';
import { useLatchedValue } from '@/lib/use-latched-value';
import { useFocusEffect, useRouter } from 'expo-router';
import { RefreshCw } from 'lucide-react-native';
import * as React from 'react';
import { LargeTitleSpace, TopBar } from '@/components/custom/collapsing-header';
import { useCollapseOnScroll } from '@/lib/collapse-on-scroll';
import { BackHandler, InteractionManager, Platform, ScrollView, View } from 'react-native';
import Animated, {
  Easing,
  LinearTransition,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GRADES_CONTENT_REVEAL_DELAY_MS,
  GRADES_CROSSFADE_MS,
  GRADES_DONE_HOLD_MS,
  GRADES_TERM_SHIFT_MS,
  LIST_REVEAL_DURATION_MS,
} from '@/lib/constants';

interface Course {
  course: string;
  name: string;
  average?: number | string;
  averages?: Record<string, number>;
  categories?: Record<string, any>;
  scores?: any[];
}

/**
 * Whether a portal reported a grade for this column at all.
 *
 * Deliberately NOT a numeric test: some districts report letter or credit
 * averages ("A", "P"), and a truthiness/`isNaN` check treated those — and a
 * legitimate 0 — as "no grade", which made the class unopenable.
 */
function hasReportedAverage(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  const text = String(value).trim();
  return text !== '' && text !== '···';
}

const dateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

interface GradesTermPageProps {
  active: boolean;
  isLoading: boolean;
  dataStillLoading: boolean;
  progress?: { percent: number; message: string };
  error: string | null;
  // The deepest selected column of this term's cascade. Switching a subtab
  // changes it without remounting the page, so it drives the content's own
  // fade/drift transition (the term-level shift only fires on the top tab).
  contentLabel: string;
  orderedClasses: Course[];
  storageMode: boolean;
  lastLoaded?: number;
  animationsEnabled: boolean;
  alreadyRevealed: boolean;
  onFirstReveal: () => void;
  gradesView: 'list' | 'card';
  hideColors: boolean;
  numberDisplay: 'decimal' | 'rounded' | 'letter' | 'letter+';
  itemHeight: number;
  onMeasureItemHeight: (h: number) => void;
  onReorder: (next: Course[]) => void;
  onOpenCourse: (course: Course) => void;
  onLoadFromStorage: () => void;
  canLoadFromStorage: boolean;
  storageLoadPulse: number;
}

// One term's whole content area — grades list/grid plus its own loading
// overlay — as a standalone, permanently-mounted component (one instance per
// visited term, kept alive after its first visit, exactly like a bottom-tab
// screen). Living in its own component (rather than being re-derived from a
// single `currentTerm` state) is what lets several terms sit side by side in
// the sliding row below and have the row's transform be the only thing that
// moves — each term's own crossfade/reveal animations run independently and
// don't need to be torn down and rebuilt when you switch away and back.
function GradesTermPage({
  active,
  isLoading,
  dataStillLoading,
  progress,
  error,
  contentLabel,
  orderedClasses,
  storageMode,
  lastLoaded,
  animationsEnabled,
  alreadyRevealed,
  onFirstReveal,
  gradesView,
  hideColors,
  numberDisplay,
  itemHeight,
  onMeasureItemHeight,
  onReorder,
  onOpenCourse,
  onLoadFromStorage,
  canLoadFromStorage,
  storageLoadPulse,
}: GradesTermPageProps) {
  // Latch the last real progress value so the loading block fades out frozen
  // at "100% / Done!" instead of collapsing to 0%/no-text once the entry is
  // cleared out of the parent's progress map.
  const displayProgress = useLatchedValue(progress);

  // Frozen at mount: whether this term's very first list reveal should play
  // its cascade. Fixed per-instance (not re-derived on every render) because
  // the list's rows only mount once they measure their width, by which point
  // a live re-derivation would have already flipped to "already revealed".
  const [shouldAnimateReveal] = React.useState(() => animationsEnabled && !alreadyRevealed);
  React.useEffect(() => {
    if (!isLoading && orderedClasses.length > 0) onFirstReveal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  // Manual crossfade between the loading block and the grades content,
  // instead of Reanimated's `entering`/`exiting` props — those unmount the
  // loading block the instant `isLoading` flips, so the two never actually
  // overlap (a blank flash between them). Content's mount condition
  // (`!isLoading`) is read fresh every render rather than from a separate
  // effect-driven state, so switching to this term while it's still loading
  // never flashes a stale "content" frame first.
  const [loadingFadingOut, setLoadingFadingOut] = React.useState(isLoading);
  const loadingOpacity = useSharedValue(isLoading ? 1 : 0);

  // Guards the very first run of the effect below: `useLayoutEffect` always
  // fires once right after mount, even when `isLoading` is already `false` at
  // that point (e.g. a term whose data came from "Load from Storage" and was
  // never in a loading state at all). On that first mount there is nothing to
  // animate FROM — either the loading block was already the only thing
  // visible (isLoading true), or the transition into this state already
  // played out in whatever screen showed before this page existed (the
  // top-level `InitialLoadingOverlay`, for the very-first term). So the first
  // run always snaps straight to the correct steady state instead of kicking
  // off a fade.
  const mountedRef = React.useRef(false);
  // Tracks the last `storageLoadPulse` this effect actually reacted to, so a
  // later, unrelated `isLoading` change (e.g. pressing Refresh) doesn't fall
  // into the "just got storage data" branch just because the pulse count is
  // still > 0 from an earlier press — that forced the block to snap back to
  // visible and immediately re-fade-out from under a genuinely fresh fetch.
  const lastHandledPulseRef = React.useRef(storageLoadPulse);

  // useLayoutEffect, not useEffect: `loadingFadingOut` must flip in the same
  // pre-paint tick `isLoading` does, or there's one painted frame where both
  // are false — the block unmounts and instantly remounts (an intermittent
  // flash off-then-on). Its setState calls can't move to render (this must
  // also kick off a Reanimated timeline via `loadingOpacity.value =`, an
  // imperative side effect, and refs can't be written during render either).
  /* eslint-disable react-hooks/set-state-in-effect */
  React.useLayoutEffect(() => {
    const pulseIsNew = storageLoadPulse !== lastHandledPulseRef.current;
    lastHandledPulseRef.current = storageLoadPulse;

    if (!mountedRef.current) {
      mountedRef.current = true;
      loadingOpacity.value = isLoading ? 1 : 0;
      setLoadingFadingOut(isLoading);
      return;
    }
    if (!animationsEnabled) {
      loadingOpacity.value = isLoading ? 1 : 0;
      setLoadingFadingOut(false);
      return;
    }
    if (pulseIsNew && storageLoadPulse > 0) {
      loadingOpacity.value = 1;
      setLoadingFadingOut(true);
      loadingOpacity.value = withTiming(0, { duration: GRADES_CROSSFADE_MS }, (finished) => {
        if (finished) runOnJS(setLoadingFadingOut)(false);
      });
      return;
    }
    if (isLoading) {
      setLoadingFadingOut(true);
      loadingOpacity.value = withTiming(1, { duration: GRADES_CROSSFADE_MS });
    } else {
      setLoadingFadingOut(true);
      loadingOpacity.value = withTiming(0, { duration: GRADES_CROSSFADE_MS }, (finished) => {
        if (finished) runOnJS(setLoadingFadingOut)(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, animationsEnabled, storageLoadPulse]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Fade and slide in lockstep: as it fades out (1 → 0) it drifts 16px down;
  // on the way in (0 → 1) it settles up from 16px below — the mirror of the
  // grade rows' own rise.
  const loadingAnimatedStyle = useAnimatedStyle(() => ({
    opacity: loadingOpacity.value,
    transform: [{ translateY: (1 - loadingOpacity.value) * 16 }],
  }));

  // Subtab (in-term) transition: switching the selected column changes
  // `contentLabel` without remounting this page. Rather than cutting straight
  // to the new column's classes and fading THAT in (which reads as a flash —
  // the old list vanishes the instant React re-renders with the new data,
  // a frame before the fade-in even starts), this holds the outgoing column's
  // classes in local state, fades them out first, and only swaps to the new
  // column's classes once fully hidden — a genuine fade-out-then-fade-in,
  // never both/neither visible at once. Skipped on first mount so it never
  // competes with the initial reveal cascade.
  const [displayedLabel, setDisplayedLabel] = React.useState(contentLabel);
  const [displayedClasses, setDisplayedClasses] = React.useState(orderedClasses);
  const pendingContentRef = React.useRef<{ label: string; classes: Course[] } | null>(null);
  const contentShift = useSharedValue(1);

  // Replays the list's upward fade-up cascade once the new column's classes
  // are swapped in, so the "upwards list animation" plays at subtab level just
  // like the web app.
  const [revealNonce, setRevealNonce] = React.useState(0);

  const swapPendingContent = React.useCallback(() => {
    const pending = pendingContentRef.current;
    if (!pending) return;
    pendingContentRef.current = null;
    setDisplayedLabel(pending.label);
    setDisplayedClasses(pending.classes);
    setRevealNonce((n) => n + 1);
    contentShift.value = withTiming(1, { duration: GRADES_TERM_SHIFT_MS, easing: EASE_SHIFT });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (contentLabel === displayedLabel) {
      // Same column, just refreshed data (e.g. a reorder) — no transition needed.
      setDisplayedClasses(orderedClasses);
      return;
    }
    if (!animationsEnabled) {
      setDisplayedLabel(contentLabel);
      setDisplayedClasses(orderedClasses);
      setRevealNonce((n) => n + 1);
      contentShift.value = 1;
      return;
    }
    pendingContentRef.current = { label: contentLabel, classes: orderedClasses };
    contentShift.value = withTiming(0, { duration: GRADES_CROSSFADE_MS }, (finished) => {
      if (finished) runOnJS(swapPendingContent)();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentLabel, orderedClasses, animationsEnabled]);

  const contentShiftStyle = useAnimatedStyle(() => ({
    opacity: contentShift.value,
  }));

  const showContentBlock = !isLoading && !loadingFadingOut;
  const showLoadingBlock = isLoading || loadingFadingOut;

  return (
    // `width: '100%'`, not the measured `stageWidth` — that starts at 0 until
    // the stage container's own onLayout fires, and using it directly here
    // squeezed this page (and, transitively, the list's own container-width
    // measurement below it) into a zero-width box for that first frame. On a
    // storage load — where there's no network delay to mask it — that showed
    // up as a tall, near-zero-width sliver of wrapped text on the left edge.
    // The page always fills its parent regardless of the measured width; only
    // the shift/drift math in `TermPageShift` actually needs `stageWidth`.
    <View style={{ width: '100%', position: 'relative' }} pointerEvents={active ? 'auto' : 'none'}>
      {showLoadingBlock && (
        <Animated.View
          style={[
            showContentBlock ? { position: 'absolute', top: 0, left: 0, right: 0 } : undefined,
            animationsEnabled ? loadingAnimatedStyle : undefined,
          ]}>
          <View className="items-center gap-3 py-6">
            {!error && (
              <>
                <Text className="text-sm text-muted-foreground">{displayProgress?.message}</Text>
                <Progress
                  value={displayProgress?.percent ?? 0}
                  indicatorClassName="bg-primary"
                  className="w-full"
                />
              </>
            )}
            {/* Kept mounted for the block's whole visible life (not just while
                `dataStillLoading`) so that on press it fades out with the rest of the
                progress block as one unit instead of popping away first. Only
                interactive while genuinely loading; during the done/fade-out tail
                it's along for the fade only. */}
            <View pointerEvents={dataStillLoading ? 'box-none' : 'none'}>
              <Button variant="outline" size="sm" onPress={onLoadFromStorage} disabled={!canLoadFromStorage}>
                <Text>Load from Storage</Text>
              </Button>
            </View>
          </View>
        </Animated.View>
      )}

      {showContentBlock && (
        <View>
          {!error && storageMode && (
            <RevealView animate={animationsEnabled} className="mb-2 rounded-lg bg-muted p-3">
              <Text className="text-sm text-muted-foreground">
                Last Loaded: {lastLoaded ? dateFormatter.format(new Date(lastLoaded)) : ''}
              </Text>
            </RevealView>
          )}

          {error && (
            <RevealView animate={animationsEnabled} className="py-6">
              <Text className="text-center text-sm text-destructive">{error}</Text>
            </RevealView>
          )}

          {!error && displayedClasses.length === 0 && (
            <RevealView animate={animationsEnabled} className="py-6">
              <Text className="text-center text-sm text-muted-foreground">No classes to display</Text>
            </RevealView>
          )}

          {!error && displayedClasses.length > 0 && (
            <Animated.View style={animationsEnabled ? contentShiftStyle : undefined}>
              {/* Offscreen probe to measure a row/card's natural height, so the list
                  below can position its absolutely-laid-out items. Measured rather
                  than hardcoded: text metrics differ per platform, and a fixed
                  height showed up as oversized gaps on web. */}
              <View
                pointerEvents="none"
                aria-hidden
                style={{
                  position: 'absolute',
                  opacity: 0,
                  left: 0,
                  width: gradesView === 'card' ? '48%' : '100%',
                }}
                onLayout={(e) => {
                  const h = Math.round(e.nativeEvent.layout.height);
                  if (h > 0) onMeasureItemHeight(h);
                }}>
                <GradesItem
                  courseName={displayedClasses[0].name}
                  id={displayedClasses[0].course}
                  grade={displayedClasses[0].average}
                  hideColors={hideColors}
                  numberDisplay={numberDisplay}
                  variant={gradesView}
                />
              </View>
              {itemHeight > 0 && (
                <ReorderableList
                  key={gradesView}
                  items={displayedClasses}
                  keyExtractor={(c) => c.course}
                  itemHeight={itemHeight}
                  gap={gradesView === 'card' ? 12 : 8}
                  numColumns={gradesView === 'card' ? 2 : 1}
                  columnGap={12}
                  animateReveal={shouldAnimateReveal}
                  revealDelayMs={GRADES_CONTENT_REVEAL_DELAY_MS}
                  revealNonce={revealNonce}
                  onReorder={onReorder}
                  renderItem={(course, isDragging) => (
                    <GradesItem
                      courseName={course.name}
                      id={course.course}
                      grade={course.average}
                      hideColors={hideColors}
                      numberDisplay={numberDisplay}
                      variant={gradesView}
                      onPress={() => !isDragging && onOpenCourse(course)}
                    />
                  )}
                />
              )}
            </Animated.View>
          )}
        </View>
      )}
    </View>
  );
}

// Matches the CSS `ease` the bottom-tab shift and the rest of the app use, so
// the cross-fade's motion curve is identical to switching bottom tabs.
const EASE_SHIFT = Easing.bezier(0.25, 0.1, 0.25, 1);

interface TermPageShiftProps {
  termIndex: number;
  // A single normalized transition: `progress` runs 0→1 while `fromIndex` fades
  // out toward `-direction` and `toIndex` fades in from `+direction`. Normalized
  // (not an index sweep) so ONLY those two pages ever animate — jumping across a
  // span, e.g. term 6→3, never lights up the pages in between.
  progress: SharedValue<number>;
  fromIndex: SharedValue<number>;
  toIndex: SharedValue<number>;
  direction: SharedValue<number>;
  stageWidth: number;
  isActive: boolean;
  animationsEnabled: boolean;
  children: React.ReactNode;
}

// One term page in the stacked cross-fade. All pages occupy the same box (the
// active one in normal flow so it drives the stage's height; the rest absolute
// overlays). A page is only ever visible if it's the source or destination of
// the current transition — every other page stays at opacity 0, so a multi-tab
// jump shows just the two endpoints fading past each other, nothing between.
function TermPageShift({
  termIndex,
  progress,
  fromIndex,
  toIndex,
  direction,
  stageWidth,
  isActive,
  animationsEnabled,
  children,
}: TermPageShiftProps) {
  const animatedStyle = useAnimatedStyle(() => {
    const p = progress.value;
    // Pure opacity cross-fade — no horizontal slide (matches the web app, which
    // only cross-fades term pages). The incoming list's own upward cascade
    // supplies the sense of motion instead of the whole page sliding.
    if (termIndex === toIndex.value) return { opacity: p };
    if (termIndex === fromIndex.value) return { opacity: 1 - p };
    // Not part of this transition — kept mounted but fully hidden.
    return { opacity: 0 };
  });

  // The active page stays in normal flow so the stage is exactly as tall as the
  // visible term; the others are absolute so they overlay without adding height.
  const base = isActive
    ? ({ position: 'relative' } as const)
    : ({ position: 'absolute', top: 0, left: 0, right: 0 } as const);

  return (
    <Animated.View
      pointerEvents={isActive ? 'auto' : 'none'}
      style={[
        base,
        animationsEnabled ? animatedStyle : isActive ? undefined : { opacity: 0 },
      ]}>
      {children}
    </Animated.View>
  );
}

export default function Screen() {
  const insets = useSafeAreaInsets();
  const { scrollY, scrollProps } = useCollapseOnScroll();
  const router = useRouter();
  const { gradesView, hideColors, numberDisplay, showPageTitles, animationsEnabled } = useAppSettings();
  const user = useCurrentUser();
  const toolMode = useStore((s) => s.toolMode);
  const setToolMode = useStore((s) => s.setToolMode);

  // While a Tools mode is active, Android back exits to the Tools tab instead
  // of falling through to the default (which — since this tab has nothing
  // beneath it in the root stack — would otherwise close the app).
  useFocusEffect(
    React.useCallback(() => {
      if (!toolMode) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        setToolMode(null);
        router.navigate('/tools' as any);
        return true;
      });
      return () => sub.remove();
    }, [toolMode, setToolMode, router])
  );

  const [terms, setTerms] = React.useState<string[]>([]);
  const [currentTerm, setCurrentTerm] = React.useState('');
  // All-in-one portals (Skyward/PowerSchool) send a `termTree` — a nested forest
  // of columns cascading to arbitrary depth (PR → term → semester → year). Roots
  // are the top tabs; each deeper level of the selected path gets its own subtab
  // bar. `selectedPath` is the root→node path of the active tab's drill-down; the
  // deepest entry is the label whose averages we show.
  const [termTree, setTermTree] = React.useState<TermNode[]>([]);
  const [selectedPath, setSelectedPath] = React.useState<string[]>([]);
  // The API's current term, so clicking a letter-group tab lands on it.
  const apiTermRef = React.useRef<string | undefined>(undefined);
  const [dataFormat, setDataFormat] = React.useState<'scores' | 'terms' | null>(null);
  const [classesByTerm, setClassesByTerm] = React.useState<Record<string, Course[]>>({});
  const [rawTermClasses, setRawTermClasses] = React.useState<Course[]>([]);
  const [loadingTerms, setLoadingTerms] = React.useState<Record<string, boolean>>({});
  const [progressByTerm, setProgressByTerm] = React.useState<
    Record<string, { percent: number; message: string }>
  >({});
  const [errorByTerm, setErrorByTerm] = React.useState<Record<string, string | null>>({});
  const [courseOrderByTerm, setCourseOrderByTerm] = React.useState<Record<string, string[] | null>>({});
  const [courseOrderLoadedTerms, setCourseOrderLoadedTerms] = React.useState<Record<string, boolean>>({});
  // Whether the "100% / Done!" state has been shown long enough to move on —
  // set after `GRADES_DONE_HOLD_MS` once a fetch pins its progress to 100, so
  // that state is actually visible instead of flashing by for a frame.
  const [doneHoldElapsed, setDoneHoldElapsed] = React.useState<Record<string, boolean>>({});
  // Whether a term's currently-shown data came from local storage (via "Load
  // from Storage") rather than a fresh network fetch, and when that snapshot
  // was captured — drives the "Last Loaded: ..." banner, mirroring the web app.
  const [storageModeByTerm, setStorageModeByTerm] = React.useState<Record<string, boolean>>({});
  const [lastLoadedByTerm, setLastLoadedByTerm] = React.useState<Record<string, number>>({});
  const [storageLoadPulseByTerm, setStorageLoadPulseByTerm] = React.useState<Record<string, number>>({});
  // Measured natural height of a single grade row/card, used to lay out the
  // reorderable list. Item content is all single-line, so its height is constant
  // regardless of width. Shared across every term's page since item sizing
  // doesn't vary by term.
  const [itemHeights, setItemHeights] = React.useState({ list: 0, card: 0 });
  // Terms that have ever been selected — each gets its own permanently-mounted
  // `GradesTermPage` (see the sliding row below), exactly like a bottom-tab
  // screen staying mounted after its first visit. `currentTerm` itself is
  // always included even before this state's effect below has run, to avoid a
  // one-frame gap where the active term has no page yet.
  const [visitedTerms, setVisitedTerms] = React.useState<Record<string, boolean>>({});

  const userHasSelectedTerm = React.useRef(false);
  // Tracks which terms have already played their reveal-on-load animation so
  // revisiting an already-loaded tab doesn't replay it (see `GradesTermPage`'s
  // `alreadyRevealed`/`onFirstReveal`).
  const revealedTermsRef = React.useRef<Set<string>>(new Set());
  const doneHoldTimers = React.useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  // A fetch whose key is flagged here has been superseded (e.g. the user tapped
  // "Load from Storage" while it was still in flight). Its async generator can't
  // be cancelled, so instead we drop every state write it tries to make from
  // that point on — otherwise its trailing progress ticks and its eventual
  // success would re-drive the loading UI and make the bar flash back in after
  // the storage data had already been shown.
  const abandonedFetchKeys = React.useRef<Record<string, boolean>>({});

  React.useEffect(() => {
    return () => {
      Object.values(doneHoldTimers.current).forEach(clearTimeout);
    };
  }, []);

  const [prevCurrentTermForVisit, setPrevCurrentTermForVisit] = React.useState(currentTerm);
  if (currentTerm !== prevCurrentTermForVisit) {
    setPrevCurrentTermForVisit(currentTerm);
    if (currentTerm) {
      setVisitedTerms((prev) => (prev[currentTerm] ? prev : { ...prev, [currentTerm]: true }));
    }
  }

  const scheduleDoneHold = React.useCallback((key: string) => {
    if (doneHoldTimers.current[key]) clearTimeout(doneHoldTimers.current[key]);
    doneHoldTimers.current[key] = setTimeout(() => {
      // Deferred past any in-flight navigation transition/interaction — firing
      // a setState mid-transition (e.g. right as another screen is pushed)
      // could race with that screen's own render and trip React's "setState
      // while rendering a different component" warning.
      InteractionManager.runAfterInteractions(() => {
        setDoneHoldElapsed((prev) => ({ ...prev, [key]: true }));
      });
    }, GRADES_DONE_HOLD_MS);
  }, []);

  const fetchClasses = React.useCallback(async (term: string | null, initial = false) => {
    const key = initial ? 'initial' : term!;
    abandonedFetchKeys.current[key] = false;
    setLoadingTerms((prev) => ({ ...prev, [key]: true }));
    setProgressByTerm((prev) => ({
      ...prev,
      [key]: { percent: initial ? 0 : 4, message: 'Initializing Connection' },
    }));
    setDoneHoldElapsed((prev) => ({ ...prev, [key]: false }));
    setErrorByTerm((prev) => ({ ...prev, [key]: null }));

    try {
      for await (const chunk of getClasses(term ?? undefined)) {
        // Superseded by a storage load — stop touching any loading state.
        if (abandonedFetchKeys.current[key]) return;
        if ('percent' in chunk && chunk.percent !== undefined) {
          setProgressByTerm((prev) => ({
            ...prev,
            [key]: { percent: chunk.percent, message: chunk.message },
          }));
        } else if (chunk.success === true) {
          const format: 'scores' | 'terms' = chunk.scoresIncluded ? 'scores' : 'terms';
          setDataFormat(format);

          if (initial) {
            // Roots of the forest are the top tabs; deeper levels cascade as
            // subtab bars. Portals without a `termTree` (HAC, per-term re-fetch)
            // fall back to a flat depth-1 forest = the terms themselves.
            const forest = chunk.termTree?.length ? chunk.termTree : flatForest(chunk.termList);
            setTermTree(forest);
            setTerms(forest.map((n: TermNode) => n.label));
            apiTermRef.current = chunk.term;
            if (!userHasSelectedTerm.current) {
              // Default selection: the path down to the API's current term.
              const path = pathToLabel(forest, chunk.term);
              const defaultPath = path.length ? path : [chunk.term];
              setCurrentTerm(defaultPath[0]);
              setSelectedPath(defaultPath);
            }

            if (format === 'terms' && chunk.termsIncluded) {
              const raw: Course[] = chunk.classes || [];
              setRawTermClasses(raw);
              const perTerm: Record<string, Course[]> = {};
              chunk.termList.forEach((t: string) => {
                perTerm[t] = [];
              });
              raw.forEach((course) => {
                chunk.termList.forEach((t: string) => {
                  const avg = course.averages?.[t];
                  // Key presence, not truthiness: an in-session but ungraded
                  // term keeps an empty-string entry and must still list the
                  // class (as "···"), while a term the class isn't in at all
                  // has no key. This also stops letter averages ("A", "P")
                  // from being dropped, which an isNaN test used to do.
                  if (course.averages && t in course.averages) {
                    perTerm[t].push({ ...course, average: avg });
                  }
                });
              });
              setClassesByTerm((prev) => ({ ...prev, ...perTerm }));
            } else {
              setClassesByTerm((prev) => ({ ...prev, [chunk.term]: chunk.classes }));
            }

            setLoadingTerms((prev) => {
              const next = { ...prev };
              delete next.initial;
              if (format === 'terms') chunk.termList.forEach((t: string) => (next[t] = false));
              else next[chunk.term] = false;
              return next;
            });
            // Pin to 100 rather than deleting the entry: the term's data is
            // ready, but the list is still gated on the async course-order
            // load (see `isLoading`). Deleting here made `progress` fall back
            // to 0 during that gap, so the bar visibly dropped to 0 and then
            // the grades appeared. The stale entry is cleared once loading
            // fully ends (see the cleanup effect below).
            setProgressByTerm((prev) => ({
              ...prev,
              initial: { percent: 100, message: 'Done!' },
            }));
            scheduleDoneHold('initial');
            // Fresh network data supersedes any earlier "loaded from storage" state.
            setStorageModeByTerm((prev) =>
              format === 'terms' ? {} : { ...prev, [chunk.term]: false }
            );
          } else if (term) {
            setClassesByTerm((prev) => ({ ...prev, [term]: chunk.classes }));
            setLoadingTerms((prev) => ({ ...prev, [term]: false }));
            setProgressByTerm((prev) => ({
              ...prev,
              [term]: { percent: 100, message: 'Done!' },
            }));
            scheduleDoneHold(term);
            setStorageModeByTerm((prev) => ({ ...prev, [term]: false }));
          }
        }
      }
    } catch (e: any) {
      setErrorByTerm((prev) => ({ ...prev, [key]: e.message ?? 'Failed to load classes' }));
      setLoadingTerms((prev) => ({ ...prev, [key]: false }));
      // No 100%/"Done!" state to show on failure — let the error render immediately.
      setDoneHoldElapsed((prev) => ({ ...prev, [key]: true }));
    }
  }, []);

  React.useEffect(() => {
    // Kicks off the initial fetch on mount; fetchClasses sets loading state as the fetch begins.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchClasses(null, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (!currentTerm) return;
    // Resolve the saved order (if any) BEFORE the list is allowed to render
    // (see `isLoading` below) — otherwise it renders in fetch order first,
    // then visibly jumps to the saved order once this resolves. Tracked per
    // term (not globally) so switching tabs doesn't affect other terms'
    // loading state while they fetch in the background.
    if (courseOrderLoadedTerms[currentTerm]) return;
    getCourseOrder(currentTerm).then((order) => {
      setCourseOrderByTerm((prev) => ({ ...prev, [currentTerm]: order }));
      setCourseOrderLoadedTerms((prev) => ({ ...prev, [currentTerm]: true }));
    });
  }, [currentTerm, courseOrderLoadedTerms]);

  const handleTabChange = (term: string) => {
    userHasSelectedTerm.current = true;
    setCurrentTerm(term);
    // Reset the drill-down to the freshly-selected top tab (a letter group
    // drills into one of its columns, since the group itself has no grade).
    setSelectedPath(pathForTab(termTree, term, apiTermRef.current));
    // All-in-one portals already hold every term's grades — just switch labels.
    if (dataFormat === 'terms' && rawTermClasses.length) return;
    if (classesByTerm[term] || loadingTerms[term]) return;
    fetchClasses(term);
  };

  // Select a column at subtab-bar level `level`: the parent itself collapses to
  // that level's own grade; a child drills one level deeper. Appends the newly
  // reachable level's default (its own roll-up) so grades resolve immediately.
  const handleSubtabChange = (level: number, value: string, parent: string) => {
    setSelectedPath((prev) => {
      const base = prev.slice(0, level + 1);
      return value === parent ? base : [...base, value];
    });
  };

  const handleLoadFromStorage = (term?: string) => {
    const isInitialLoad = !term && !!loadingTerms.initial;
    const termToLoad = term ?? (isInitialLoad ? getInitialTerm() : currentTerm);
    if (!termToLoad) return;
    const latestLoad = getStoredGradesView(termToLoad);
    if (!latestLoad) return;
    // Silence the in-flight fetch this button is short-circuiting, so its
    // remaining progress ticks / success can't re-show the loading UI on top of
    // the storage data we're about to render (the "flash out then in" glitch).
    abandonedFetchKeys.current[isInitialLoad ? 'initial' : termToLoad] = true;
    // MUST stay synchronous. This whole handoff has to land in ONE event-handler
    // commit so `isLoading` drops exactly once and the overlay fades cleanly. An
    // earlier version `await`ed the saved course order first, which split the
    // updates across ticks — the overlay's fade and the term page's reveal then
    // desynced (overlay vanished, "Last Loaded" animated, then the bar replayed
    // its fade late). So mark the order resolved NOW so `isLoading` isn't pinned
    // on `!courseOrderLoaded`, and fetch the real saved order in the background;
    // the list just re-orders (animated) when it arrives instead of blocking.
    // The top tab shown: a cascade's root, while `termToLoad` may be its leaf. All
    // per-tab UI state below is keyed by it.
    let tab = termToLoad;
    if (isInitialLoad) {
      // Rebuild the cascade from storage: prefer the live forest, else the
      // persisted `termTree` (so nested subtabs survive an offline load), only
      // falling back to a flat forest when no tree was ever stored.
      const storedTree = getTermTree();
      const forest = termTree.length
        ? termTree
        : storedTree.length
          ? storedTree
          : flatForest(getTermList());
      setTermTree(forest);
      setTerms(forest.map((n) => n.label));
      const path = pathToLabel(forest, termToLoad);
      const defaultPath = path.length ? path : [termToLoad];
      tab = defaultPath[0];
      apiTermRef.current = apiTermRef.current ?? termToLoad;
      setCurrentTerm(tab);
      setSelectedPath(defaultPath);
      // All-in-one portals resolve grades from a per-class `averages` dict read
      // by the selected column label; rebuild that from history so the cascading
      // subtabs render offline just like a live payload.
      if (isStoredAllInOne()) {
        setDataFormat('terms');
        setRawTermClasses(reconstructAllInOneClassesFromHistory());
      } else {
        // Per-term portals (HAC) read `classesByTerm`, but only once the format
        // is known — left null, every class was filtered out.
        setDataFormat('scores');
      }
    }
    if (!courseOrderLoadedTerms[tab]) {
      setCourseOrderLoadedTerms((prev) => ({ ...prev, [tab]: true }));
      getCourseOrder(tab).then((order) => {
        setCourseOrderByTerm((prev) => ({ ...prev, [tab]: order }));
      });
    }
    setClassesByTerm((prev) => ({ ...prev, [termToLoad]: latestLoad.classes }));
    // Deliberately DON'T touch `progressByTerm` here: the overlay should fade
    // out showing whatever it currently reads (frozen via its own
    // `lastProgressRef`), not jump to "100% / Done!" the instant the button is
    // pressed. It just dissolves on the spot as the grades take over.
    setLoadingTerms((prev) => ({ ...prev, initial: false, [tab]: false }));
    setStorageModeByTerm((prev) => ({ ...prev, [tab]: true }));
    setStorageLoadPulseByTerm((prev) => ({ ...prev, [tab]: (prev[tab] ?? 0) + 1 }));
    setLastLoadedByTerm((prev) => ({ ...prev, [tab]: latestLoad.loadedAt }));
    setErrorByTerm((prev) => ({ ...prev, [tab]: null }));
    // This bypasses `fetchClasses`, so nothing would otherwise ever clear the
    // "100%/Done!" hold it normally schedules — `doneHoldElapsed` for this key
    // could still be sitting at `false` from whatever fetch was in flight when
    // the button was pressed, which left `isLoading` stuck true forever (the
    // button itself would vanish since it's gated on the real loading state,
    // but the loading screen never went away). Storage data is available
    // instantly, so there's no hold to show — mark it satisfied directly.
    setDoneHoldElapsed((prev) => ({ ...prev, initial: true, [tab]: true }));
  };

  // Filters + orders a term's classes for display. `term` is the top tab (used
  // for the saved course order); `label` is the deepest selected column of that
  // tab's cascade (root, an intermediate, or a leaf) whose averages we read — so
  // every term's `GradesTermPage` can compute its own data independently.
  const getOrderedClassesForTerm = React.useCallback(
    (term: string, label: string): Course[] => {
      let filtered: Course[];
      if (dataFormat === 'scores') filtered = classesByTerm[term] || [];
      else if (!label) filtered = [];
      else {
        filtered = rawTermClasses
          .filter((course) => {
            // Key presence, not truthiness — see the note in fetchClasses.
            return !!course.averages && label in course.averages;
          })
          .map((course) => ({ ...course, average: course.averages![label] }));
      }
      return applyCourseOrder(filtered, courseOrderByTerm[term] ?? null, (c) => c.course);
    },
    [dataFormat, classesByTerm, rawTermClasses, courseOrderByTerm]
  );

  const handleReorder = (term: string, next: Course[]) => {
    const order = next.map((c) => c.course);
    setCourseOrderByTerm((prev) => ({ ...prev, [term]: order }));
    setCourseOrder(term, order);
  };

  const courseOrderLoaded = !!courseOrderLoadedTerms[currentTerm];
  const progressKey = progressByTerm[currentTerm] ? currentTerm : 'initial';
  const doneHoldPending = !(doneHoldElapsed[progressKey] ?? true);
  // Real data-loading state, without the artificial "100%/Done!" hold — used
  // to gate "Load from Storage", which has nothing left to do once the data
  // has actually arrived. Without this split, the button stayed enabled
  // through the hold window (since the term's storage data now exists) but
  // pressing it did nothing, because there was nothing left to load.
  const dataStillLoading = loadingTerms[currentTerm] || loadingTerms.initial || !courseOrderLoaded;
  const isLoading = dataStillLoading || doneHoldPending;

  // The term/subterm tab bars are held back until the first content reveal.
  // Without this they mount the instant the fetch reports its term list — well
  // before the grades clear the "Done!" hold and the async course-order load —
  // so they popped in "seconds early" and on their own. Once revealed they stay
  // mounted (so switching tabs later doesn't replay their entrance); the grades
  // area below handles its own per-term loading from then on.
  const [chromeRevealed, setChromeRevealed] = React.useState(false);
  const [prevIsLoadingForChrome, setPrevIsLoadingForChrome] = React.useState(isLoading);
  if (isLoading !== prevIsLoadingForChrome) {
    setPrevIsLoadingForChrome(isLoading);
    if (!isLoading) setChromeRevealed(true);
  }
  // `chromeRevealed || !isLoading`, not just `chromeRevealed`: even though the
  // adjustment above applies in the same render `isLoading` flips (no frame
  // lag), the `!isLoading` term is kept as a belt-and-suspenders guard so the
  // tabs never wait on `chromeRevealed` catching up.
  const showTabs = (chromeRevealed || !isLoading) && terms.length > 0;

  // The pre-tabs `InitialLoadingOverlay` fades out IN PLACE (its own opacity,
  // keyed off `isLoading`) rather than being torn off the frame `showTabs`
  // flips true. Gating its mount on `!showTabs` made it cut instantly / replay
  // its exit late and out of sync (esp. on a storage load); this latch keeps it
  // mounted until its own fade reports done via `onFadedOut`.
  const [initialOverlayDone, setInitialOverlayDone] = React.useState(false);

  const handleRefresh = () => {
    useStore.getState().clearCache();
    // All-in-one portals (Skyward/PowerSchool) serve every column's average in
    // ONE payload, which `getOrderedClassesForTerm` reads out of
    // `rawTermClasses`. A per-term re-fetch only writes `classesByTerm`, which
    // that path ignores — so Refresh appeared to do nothing at all. Re-run the
    // initial load instead, which is what actually refreshes those portals.
    if (dataFormat === 'terms' || !currentTerm) fetchClasses(null, true);
    else fetchClasses(currentTerm);
  };

  // `term` is the top tab; `label` is the deepest selected column of its cascade
  // (what the grade shown belongs to, and what detail should be fetched for).
  const openCourse = (term: string, label: string, course: Course) => {
    // `!course.average` also refused a legitimate 0 average (and any letter
    // average), so those classes could not be opened at all.
    // Notes don't depend on a grade, so any class can have them.
    if (toolMode !== 'notes' && !hasReportedAverage(course.average)) return;
    // Opening a class marks its change badges as seen.
    useStore.getState().dismissGradeChange(`${course.course}|${course.name}`);
    if (toolMode) {
      router.push({
        pathname: '/grades/tools/[type]/[id]',
        params: {
          type: toolMode,
          id: course.course,
          name: course.name,
          average: String(course.average ?? ''),
          term: label,
        },
      });
      return;
    }
    router.push({
      pathname: '/grades/[id]',
      params: {
        id: course.course,
        name: course.name,
        average: String(course.average),
        term,
        subterm: label,
        dataFormat: dataFormat ?? '',
      },
    });
  };

  // Horizontal shift between term pages, mirroring the root tab bar's own
  // "shift" transition (see the `animation: 'shift'` option in
  // app/(tabs)/_layout.tsx): every visited term gets a permanently-mounted
  // `GradesTermPage` laid out side by side in a row (see the JSX below), and
  // switching terms just translates that row — each page's own content and
  // loading animations keep running independently underneath, instead of a
  // frozen snapshot standing in for the outgoing page.
  const [stageWidth, setStageWidth] = React.useState(0);
  // The stacked cross-fade is driven by a single normalized transition: only the
  // page we're leaving (`shiftFrom`) and the page we're going to (`shiftTo`)
  // animate as `shiftProgress` runs 0→1; `shiftDirection` (±1) gives the drift
  // its side. Because it's normalized rather than an index sweep, crossing a
  // span of tabs (e.g. 6→3) fades only those two endpoints — the pages in
  // between never light up. Kept in index-space — width only scales the drift
  // inside each page's worklet — so a `stageWidth` re-measure can't snap it.
  const shiftProgress = useSharedValue(1);
  const shiftFrom = useSharedValue(0);
  const shiftTo = useSharedValue(0);
  const shiftDirection = useSharedValue(0);
  const currentIndex = Math.max(0, terms.indexOf(currentTerm));
  const prevIndexRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (terms.length === 0) return;
    const from = prevIndexRef.current;
    prevIndexRef.current = currentIndex;
    // First positioning (no prior term), animations off, or a re-render at the
    // same index: snap — from and to collapse to the active page, shown at once.
    if (!animationsEnabled || from === null || from === currentIndex) {
      shiftFrom.value = currentIndex;
      shiftTo.value = currentIndex;
      shiftDirection.value = 0;
      shiftProgress.value = 1;
      return;
    }
    // A genuine switch: cross-fade the outgoing page out and the incoming in.
    shiftFrom.value = from;
    shiftTo.value = currentIndex;
    shiftDirection.value = Math.sign(currentIndex - from);
    shiftProgress.value = 0;
    shiftProgress.value = withTiming(1, {
      duration: GRADES_TERM_SHIFT_MS,
      easing: EASE_SHIFT,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, terms.length, animationsEnabled]);

  return (
    <View className="flex-1 bg-screen">
      {toolMode ? (
        <ScreenHeader
          title={showPageTitles ? TOOL_TITLES[toolMode] : ''}
          onBack={() => {
            setToolMode(null);
            router.navigate('/tools' as any);
          }}
        />
      ) : (
        <TopBar
          title="Grades"
          scrollY={scrollY}
          right={
            <Button
              onPress={handleRefresh}
              size="icon"
              variant="ghost"
              className="rounded-full"
              disabled={isLoading}>
              <Icon as={RefreshCw} className="size-5" />
            </Button>
          }
        />
      )}

      <ScrollView
        {...scrollProps}
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        className="flex-1 px-4">
        {!toolMode && <LargeTitleSpace />}
        {/* Outer relative wrapper so the initial-reveal progress overlay (below)
            can pin itself over the top of the tabs + stage without being pushed
            around when the tabs mount. */}
        <View style={{ position: 'relative' }}>
        {showTabs && (
          <RevealView
            animate={animationsEnabled}
            // Native only: Reanimated's web layout transition pins the element
            // `position: absolute` once it finishes, pulling the tabs out of flow
            // so the term stage slid up underneath them.
            layout={
              animationsEnabled && Platform.OS !== 'web'
                ? LinearTransition.duration(GRADES_CROSSFADE_MS)
                : undefined
            }>
            <Tabs value={currentTerm} onValueChange={handleTabChange} className="mb-3 w-full">
              <TabsList className="w-full">
                {terms.map((term) => (
                  <TabsTrigger key={term} value={term} className="flex-1">
                    <Text>{term}</Text>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            {/* One subtab bar per level of the selected path that has children,
                so the cascade shows as many rows as the district defines. The
                first pill in each bar is the parent's own roll-up grade. */}
            {barsForPath(termTree, selectedPath).map((bar, level) => (
              <Tabs
                key={bar.parent}
                value={bar.selected}
                onValueChange={(v) => handleSubtabChange(level, v, bar.parent)}
                className="mb-3 w-full">
                <TabsList className="w-full">
                  {(bar.showParent ? [bar.parent, ...bar.options] : bar.options).map((sub) => (
                    <TabsTrigger key={sub} value={sub} className="flex-1">
                      <Text>{sub}</Text>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            ))}
          </RevealView>
        )}

        {showTabs ? (
          // Stacked cross-fade stage: every visited term's page occupies the
          // same box (active in flow, the rest absolute overlays) and fades
          // between the others via `TermPageShift`. `overflow: hidden` clips the
          // small drift so a fading page never bleeds past the edge.
          <View
            style={{ overflow: 'hidden' }}
            onLayout={(e) => setStageWidth(Math.round(e.nativeEvent.layout.width))}>
            {/* eslint-disable-next-line react-hooks/refs */}
            {terms.map((term) => {
              const isActive = term === currentTerm;
              // Never-visited, non-active terms have nothing to show and no
              // layout slot to hold (pages are stacked, not in a row), so skip
              // mounting them entirely until they're first selected.
              if (!isActive && !visitedTerms[term]) return null;
              // Active tab shows its deepest selected column; inactive tabs show
              // their own root roll-up.
              const label = isActive
                ? (selectedPath[selectedPath.length - 1] || term)
                : pathForTab(termTree, term, apiTermRef.current).slice(-1)[0];
              const courseOrderLoadedForTerm = !!courseOrderLoadedTerms[term];
              const dataStillLoadingForTerm = !!loadingTerms[term] || !courseOrderLoadedForTerm;
              const doneHoldPendingForTerm = !(doneHoldElapsed[term] ?? true);
              const isLoadingForTerm = dataStillLoadingForTerm || doneHoldPendingForTerm;
              return (
                <TermPageShift
                  key={term}
                  termIndex={terms.indexOf(term)}
                  progress={shiftProgress}
                  fromIndex={shiftFrom}
                  toIndex={shiftTo}
                  direction={shiftDirection}
                  stageWidth={stageWidth}
                  isActive={isActive}
                  animationsEnabled={animationsEnabled}>
                  <GradesTermPage
                    active={isActive}
                    isLoading={isLoadingForTerm}
                    dataStillLoading={dataStillLoadingForTerm}
                    progress={progressByTerm[term] ?? progressByTerm.initial}
                    error={errorByTerm[term] ?? null}
                    contentLabel={label}
                    orderedClasses={getOrderedClassesForTerm(term, label)}
                    storageMode={!!storageModeByTerm[term]}
                    lastLoaded={lastLoadedByTerm[term]}
                    animationsEnabled={animationsEnabled}
                    // Intentionally read/written outside an effect: this ref is a mount-time
                    // flag store, not reactive state — turning it into state would add a
                    // re-render (of every visited term page) every time a new term first
                    // reveals, which is exactly what the ref avoids.
                    alreadyRevealed={revealedTermsRef.current.has(term)}
                    onFirstReveal={() => revealedTermsRef.current.add(term)}
                    gradesView={gradesView}
                    hideColors={hideColors}
                    numberDisplay={numberDisplay}
                    itemHeight={itemHeights[gradesView]}
                    onMeasureItemHeight={(h) =>
                      setItemHeights((prev) =>
                        prev[gradesView] === h ? prev : { ...prev, [gradesView]: h }
                      )
                    }
                    onReorder={(next) => handleReorder(term, next)}
                    onOpenCourse={(course) => openCourse(term, label, course)}
                    onLoadFromStorage={() => handleLoadFromStorage(term)}
                    canLoadFromStorage={!!getStoredGradesView(term)}
                    storageLoadPulse={storageLoadPulseByTerm[term] ?? 0}
                  />
                </TermPageShift>
              );
            })}
          </View>
        ) : (
          // Pre-tabs phase: no term is selected yet, so there's nothing to page
          // between — just surface a startup failure if the very first fetch
          // errored (its own loading overlay is the "Initial reveal" block below).
          errorByTerm.initial && (
            <RevealView animate={animationsEnabled} className="py-6">
              <Text className="text-center text-sm text-destructive">{errorByTerm.initial}</Text>
            </RevealView>
          )
        )}

        {/* Initial reveal: see InitialLoadingOverlay. Pinned over the top of the
            whole scroll area so the tabs and grades can animate in beneath it
            without displacing it; fades out in place (its own opacity, keyed off
            `isLoading`) and only unmounts once that fade reports done — so it
            genuinely overlaps the tabs/term page mounting underneath, whether
            the load finished normally or via "Load from Storage". */}
        {!initialOverlayDone && (
          <InitialLoadingOverlay
            isLoading={isLoading}
            dataStillLoading={dataStillLoading}
            progress={progressByTerm[currentTerm] || progressByTerm.initial}
            animationsEnabled={animationsEnabled}
            onLoadFromStorage={() => handleLoadFromStorage()}
            canLoadFromStorage={!!getStoredGradesView(loadingTerms.initial ? getInitialTerm() : currentTerm)}
            onFadedOut={() => setInitialOverlayDone(true)}
          />
        )}
        </View>
      </ScrollView>
    </View>
  );
}

interface InitialLoadingOverlayProps {
  isLoading: boolean;
  dataStillLoading: boolean;
  progress?: { percent: number; message: string };
  animationsEnabled: boolean;
  onLoadFromStorage: () => void;
  canLoadFromStorage: boolean;
  // Fired once the fade-out has fully finished, so the parent can drop the
  // overlay for good. The parent keeps it mounted until then — it must NOT be
  // torn off earlier (e.g. the instant tabs appear), or the fade never plays.
  onFadedOut: () => void;
}

// The very first load, before any term tabs exist — pinned over the whole
// scroll area (where the tabs and grades will appear) so it doesn't get shoved
// down when they mount. It fades out IN PLACE the moment `isLoading` flips
// false (never remounting, never snapshotting), so a "Load from Storage" press
// just dissolves it on the spot rather than cutting it and replaying it late.
function InitialLoadingOverlay({
  isLoading,
  dataStillLoading,
  progress,
  animationsEnabled,
  onLoadFromStorage,
  canLoadFromStorage,
  onFadedOut,
}: InitialLoadingOverlayProps) {
  // Latch the last real progress so it fades out frozen at whatever it was
  // showing, instead of blanking if the parent clears the entry mid-fade.
  const displayProgress = useLatchedValue(progress);

  const opacity = useSharedValue(1);
  // One-way latch: this overlay is a one-shot. It sits at full opacity while
  // loading, then fades out exactly once and is done. It NEVER fades back in —
  // so no amount of `isLoading` jitter (a stray re-render, a state landing a
  // tick late) can make it disappear-then-reappear. It just stays put until the
  // single fade-out runs.
  const startedFadingRef = React.useRef(false);

  // useLayoutEffect so the fade is armed in the same pre-paint tick `isLoading`
  // flips — no frame where the overlay is at full opacity after content mounts.
  React.useLayoutEffect(() => {
    if (startedFadingRef.current) return; // already faded (or fading) — one-shot
    if (isLoading) return; // still loading: hold at full opacity, mounted
    startedFadingRef.current = true;
    if (!animationsEnabled) {
      opacity.value = 0;
      onFadedOut();
      return;
    }
    opacity.value = withTiming(0, { duration: GRADES_CROSSFADE_MS }, (finished) => {
      if (finished) runOnJS(onFadedOut)();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, animationsEnabled]);

  // Fade and slide in lockstep: as it fades out (1 → 0) it drifts 16px down.
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: (1 - opacity.value) * 16 }],
  }));

  return (
    <Animated.View
      // `box-none` so the overlay itself never intercepts a tap: it is pinned
      // over the term tabs, and while it faded out it was still swallowing
      // presses on them. Its own button stays tappable.
      pointerEvents="box-none"
      style={[
        { position: 'absolute', top: 0, left: 0, right: 0 },
        animationsEnabled ? animatedStyle : undefined,
      ]}>
      <View className="items-center gap-3 py-6">
        <Text className="text-sm text-muted-foreground">{displayProgress?.message}</Text>
        <Progress
          value={displayProgress?.percent ?? 0}
          indicatorClassName="bg-primary"
          className="w-full"
        />
        <View pointerEvents={dataStillLoading ? 'box-none' : 'none'}>
          <Button variant="outline" size="sm" onPress={onLoadFromStorage} disabled={!canLoadFromStorage}>
            <Text>Load from Storage</Text>
          </Button>
        </View>
      </View>
    </Animated.View>
  );
}
