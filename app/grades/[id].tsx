import { GlassView } from '@/components/ui/glass-card';
import { AssignmentCard, type AssignmentScore } from '@/components/custom/assignment-card';
import type { CategoryCardData } from '@/components/custom/category-card';
import { GradeStatsRow, RingCard } from '@/components/custom/grade-stats';
import { Spinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { getSingleClass } from '@/lib/grades-api';
import { getLatestGradesLoad, addGradesLoad, reconstructClassDetailFromHistory, hasClassDetailInStorage } from '@/lib/grades-store';
import { transformGroupsToCategories } from '@/lib/utils';
import { useStore } from '@/lib/store';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Calculator, HardDriveDownload } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface ClassDetail {
  courseName: string;
  id: string;
  grade: number;
  categories: Record<string, CategoryCardData>;
  scores: AssignmentScore[];
  // Present for a semester (Skyward SM1/SM2): the component terms, each graded
  // on its own categories/assignments and weighted into the semester grade.
  groups?: Record<string, any>;
}

export default function GradesDetailScreen() {
  const params = useLocalSearchParams<{
    id: string;
    name?: string;
    average?: string;
    term?: string;
    subterm?: string;
    dataFormat?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // Assignments that appeared in the latest load get a star (set when the class
  // was opened from the grades list — see dismissGradeChange).
  const viewedChange = useStore((s) => s.viewedGradeChanges[`${params.id}|${params.name ?? ''}`]);
  const newNames = React.useMemo(() => new Set(viewedChange?.newAssignments ?? []), [viewedChange]);

  const [detail, setDetail] = React.useState<ClassDetail | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Lets "Load from Storage" abort the in-flight /single-class fetch so its late
  // response can't overwrite the storage snapshot we just showed.
  const cancelFetchRef = React.useRef<null | (() => void)>(null);

  // The term/subterm label the stored detail is keyed under (deepest selected).
  const storageLabel = params.subterm && params.subterm !== 'All' ? params.subterm : (params.term || '');

  // Populate the detail from stored history instead of the network — the offline
  // counterpart to the /single-class fetch. Also aborts any in-flight fetch, so
  // it doubles as "stop the load in place and load from storage instead".
  const loadDetailFromStorage = React.useCallback(() => {
    const { id, name, average } = params;
    if (!id || !storageLabel) return;
    const stored = reconstructClassDetailFromHistory(storageLabel, id, name ?? '');
    if (!stored) return;
    cancelFetchRef.current?.();
    setDetail({
      courseName: name ?? '',
      id,
      grade: parseFloat(String(stored.average ?? average ?? 0)),
      categories: stored.categories ?? {},
      scores: stored.scores ?? [],
    });
    setError(null);
    setLoading(false);
  }, [params, storageLabel]);

  const detailStorageAvailable = !!params.id &&
    hasClassDetailInStorage(storageLabel, params.id, params.name ?? '');

  React.useEffect(() => {
    const { id, name, average, term, subterm } = params;
    if (!id || !term) return;

    // Prefer whatever's already in the persisted grades store (populated by
    // getClasses) — "scores"-format schools already include categories/scores
    // there, so no extra request is needed.
    const stored = getLatestGradesLoad(term)?.classes.find((c: any) => c.course === id);
    if (stored?.categories) {
      // This effect loads detail for the current id, falling through to an async
      // fetch below when nothing is cached — both branches belong in one effect.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDetail({
        courseName: stored.name ?? name ?? '',
        id,
        grade: parseFloat(String(stored.average ?? average ?? 0)),
        categories: stored.categories,
        scores: stored.scores ?? [],
      });
      return;
    }

    // Otherwise ("terms" format), fetch full detail for this course.
    let cancelled = false;
    cancelFetchRef.current = () => {
      cancelled = true;
      setLoading(false);
    };
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const subtermOption = subterm && subterm !== 'All' ? subterm : undefined;
        const result = await getSingleClass(term, id, { subterm: subtermOption });
        if (cancelled) return;
        if (result.success && result.class) {
          const raw = result.class;
          const groups = raw.groups && typeof raw.groups === 'object' ? raw.groups : undefined;
          const isMultiGroup = groups && Object.keys(groups).length > 1;
          const transformed = transformGroupsToCategories(raw);
          setDetail({
            courseName: transformed.name ?? name ?? '',
            id,
            grade: parseFloat(String(transformed.average ?? average ?? 0)),
            categories: transformed.categories ?? {},
            scores: transformed.scores ?? [],
            groups: isMultiGroup ? groups : undefined,
          });
          // Persist the fetched detail so history / "Load from Storage" have the
          // scores for this class + term. Skip multi-group semesters: their flat
          // categories would otherwise short-circuit the fast path and lose the
          // per-term view on the next visit (they re-fetch instead, which is cheap).
          if (!isMultiGroup) {
            const label = subtermOption || term;
            addGradesLoad(label, [{
              course: id,
              name: transformed.name ?? name ?? '',
              average: transformed.average ?? average,
              categories: transformed.categories ?? {},
              scores: transformed.scores ?? [],
            }]);
          }
        }
      } catch (e: any) {
        if (!cancelled) setError(e.message ?? 'Failed to load class details');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [params.id, params.term, params.subterm]);

  return (
    <View className="flex-1 bg-screen">
      <View className="flex-row items-center gap-3 px-4 py-3">
        <Button variant="ghost" size="icon" className="-ml-2 rounded-full" onPress={() => router.back()}>
          <Icon as={ArrowLeft} className="size-6 text-foreground" />
        </Button>
        <View className="flex-1 min-w-0">
          <Text className="text-xl font-bold" numberOfLines={1}>
            {detail?.courseName ?? params.name ?? ''}
          </Text>
          <Text className="text-sm text-muted-foreground">{params.id}</Text>
        </View>
        {/* The "Load from Storage" control lives below the loading spinner
            (mirroring the main grades page), not up here. */}
        <Pressable
          onPress={() =>
            router.push({
              pathname: '/tools',
              params: {
                courseId: params.id,
                courseName: detail?.courseName ?? params.name ?? '',
                average: String(detail?.grade ?? params.average ?? ''),
                term: params.term ?? '',
              },
            })
          }
          className="items-center justify-center gap-1 px-1 active:opacity-70">
          <Icon as={Calculator} className="size-5 text-muted-foreground" />
          <Text className="text-[11px] font-medium text-muted-foreground">Tools</Text>
        </Pressable>
      </View>

      {loading && (
        <View className="flex-1 items-center justify-center gap-3">
          <Spinner size="large" />
          <Text className="text-muted-foreground">Loading class details...</Text>
          {/* Same affordance as the main grades page: stop the in-flight fetch
              and show the last stored assignments instead. */}
          {detailStorageAvailable && (
            <Button variant="outline" size="sm" onPress={loadDetailFromStorage}>
              <Icon as={HardDriveDownload} className="size-4" />
              <Text>Load from Storage</Text>
            </Button>
          )}
        </View>
      )}

      {!loading && error && (
        <View className="flex-1 items-center justify-center gap-4 px-6">
          <Text className="text-center text-destructive">{error}</Text>
          {detailStorageAvailable && (
            <Button variant="outline" size="sm" onPress={loadDetailFromStorage}>
              <Icon as={HardDriveDownload} className="size-4" />
              <Text>Load from Storage</Text>
            </Button>
          )}
        </View>
      )}

      {!loading && !error && detail && (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingHorizontal: 16, gap: 20 }}
          className="flex-1">
          {/* Semester overall ring — the average of the terms below. */}
          {detail.groups ? (
            <>
              <View className="items-center gap-1">
                <RingCard grade={detail.grade} />
                <Text className="text-sm text-muted-foreground">Semester average</Text>
              </View>
              {Object.entries(detail.groups)
                .sort(([a], [b]) => {
                  const rank = (t: string) => {
                    const m = /^(\d+)/.exec(t);
                    if (m) return parseInt(m[1]);
                    if (/^EX/i.test(t)) return 90 + (parseInt((/\d+/.exec(t) || [])[0] || '0') || 0);
                    return 50;
                  };
                  return rank(a) - rank(b);
                })
                .map(([termName, group]: [string, any]) => {
                const weight = parseFloat(group?.weight);
                const termScores: AssignmentScore[] = Array.isArray(group?.scores) ? group.scores : [];
                const termCats: Record<string, CategoryCardData> = group?.categories ?? {};
                return (
                  <GlassView key={termName} className="gap-3 rounded-xl border border-panel-border bg-card p-3">
                    <View className="flex-row items-center justify-between">
                      <View className="flex-row items-baseline gap-2">
                        <Text className="text-lg font-semibold">{termName}</Text>
                        {Number.isFinite(weight) && weight > 0 && (
                          <Text className="text-xs text-muted-foreground">{weight}% of semester</Text>
                        )}
                      </View>
                      {group?.grade !== undefined && group?.grade !== '' && (
                        <Text className="text-lg font-semibold">{group.grade}</Text>
                      )}
                    </View>
                    {Object.keys(termCats).length > 0 && (
                      // p-3 + border on each side of this term's card.
                      <GradeStatsRow categories={termCats} inset={26} />
                    )}
                    {termScores.length > 0 ? (
                      <View className="gap-2">
                        {termScores.map((score, i) => (
                          <AssignmentCard key={i} score={score} isNew={newNames.has(score.name)} />
                        ))}
                      </View>
                    ) : (
                      <Text className="text-sm text-muted-foreground">No assignments recorded for this term.</Text>
                    )}
                  </GlassView>
                );
              })}
            </>
          ) : (
            <>
              <GradeStatsRow
                ring={<RingCard grade={detail.grade} />}
                categories={detail.categories}
              />

              <View className="gap-2">
                <Text className="text-lg font-semibold">Assignments</Text>
                <View className="gap-2">
                  {detail.scores.map((score, i) => (
                    <AssignmentCard key={i} score={score} isNew={newNames.has(score.name)} />
                  ))}
                </View>
              </View>
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}
