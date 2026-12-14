import { PinGate } from '@/components/custom/pin-gate';
import { ScreenHeader } from '@/components/custom/screen-header';
import { Spinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { getTranscript } from '@/lib/grades-api';
import { useCurrentUser, useStore } from '@/lib/store';
import { Paperclip, Plus, Trash2 } from 'lucide-react-native';
import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// `gpa` / `rank` hold the RAW TEXT the user typed, not a parsed number.
// Parsing on every keystroke made a decimal GPA impossible to enter: typing
// "3.8" produced parseFloat("3.") === 3, which re-rendered the field as "3" and
// swallowed the decimal point. Garbage input also became NaN and rendered as the
// literal text "NaN". Parsing happens once, in `predictRank`.
interface RankPoint {
  id: number;
  gpa: string;
  rank: string;
}

function DiffChip({ value }: { value: number }) {
  // Lower rank number is better, so the color logic is inverted from a plain
  // diff. Theme classes rather than fixed hex: the old light-mode greens/reds
  // sat as pale blocks on a dark background.
  const tone =
    value < 0
      ? 'bg-green-100 dark:bg-green-900'
      : value > 0
        ? 'bg-red-100 dark:bg-red-900'
        : 'bg-muted';
  const text =
    value < 0
      ? 'text-green-700 dark:text-green-200'
      : value > 0
        ? 'text-red-700 dark:text-red-200'
        : 'text-muted-foreground';
  return (
    <View className={`rounded px-1.5 py-0.5 ${tone}`}>
      <Text className={`text-xs font-semibold ${text}`}>
        {value > 0 ? '+' : ''}
        {value}
      </Text>
    </View>
  );
}

function StatCard({
  label,
  value,
  colorClass,
  children,
}: {
  label: string;
  value: string;
  colorClass: string;
  children?: React.ReactNode;
}) {
  return (
    <View className={`flex-1 gap-1 rounded-lg border p-3 ${colorClass}`}>
      <Text className="text-xs font-medium opacity-80">{label}</Text>
      <View className="flex-row items-center gap-2">
        <Text className="text-xl font-bold">{value}</Text>
        {children}
      </View>
    </View>
  );
}

export default function RankCalculatorScreen() {
  return (
    <PinGate title="Rank Calculator">
      <RankCalculatorContent />
    </PinGate>
  );
}

function RankCalculatorContent() {
  const insets = useSafeAreaInsets();
  const user = useCurrentUser();
  const changeUserData = useStore((s) => s.changeUserData);

  const [loading, setLoading] = React.useState(true);
  const [currentRank, setCurrentRank] = React.useState<number | null>(null);
  const [classSize, setClassSize] = React.useState<number | null>(null);
  const [rankPoints, setRankPoints] = React.useState<RankPoint[]>([]);
  const [userRankGPA, setUserRankGPA] = React.useState('');
  const [transcriptGPA, setTranscriptGPA] = React.useState<number | null>(null);
  const nextRankId = React.useRef(1);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const data = await getTranscript();
        if (cancelled || !data.success || !data.transcriptData) return;

        if (data.transcriptData['Weighted GPA*']) {
          setTranscriptGPA(parseFloat(data.transcriptData['Weighted GPA*']));
        }

        if (data.transcriptData['rank']) {
          const parts = String(data.transcriptData['rank']).split('/');
          if (parts.length === 2) {
            const rank = parseInt(parts[0].trim());
            const size = parseInt(parts[1].trim());
            if (!isNaN(rank) && !isNaN(size)) {
              setCurrentRank(rank);
              setClassSize(size);
            }
          }
        }

        if (user?.rankDataPoints?.length) {
          const points = user.rankDataPoints.map((p, idx) => ({
            id: idx + 1,
            gpa: p.gpa === null || p.gpa === undefined || !Number.isFinite(p.gpa) ? '' : String(p.gpa),
            rank: p.rank === null || p.rank === undefined || !Number.isFinite(p.rank) ? '' : String(p.rank),
          }));
          setRankPoints(points);
          nextRankId.current = points.length + 1;
        } else {
          setRankPoints([
            { id: 1, gpa: '', rank: '' },
            { id: 2, gpa: '', rank: '' },
          ]);
          nextRankId.current = 3;
        }
      } catch (e) {
        console.error('Failed to load transcript for rank calculator', e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const predictRank = (targetGPA: number) => {
    const validPoints = rankPoints
      .map((p) => ({ gpa: parseFloat(p.gpa), rank: parseInt(p.rank, 10) }))
      .filter((p) => Number.isFinite(p.gpa) && Number.isFinite(p.rank));

    if (validPoints.length === 0) return null;
    if (validPoints.length === 1) return clampRank(validPoints[0].rank);

    const n = validPoints.length;
    const sumX = validPoints.reduce((sum, p) => sum + p.gpa, 0);
    const sumY = validPoints.reduce((sum, p) => sum + p.rank, 0);
    const sumXY = validPoints.reduce((sum, p) => sum + p.gpa * p.rank, 0);
    const sumX2 = validPoints.reduce((sum, p) => sum + p.gpa * p.gpa, 0);

    const denominator = n * sumX2 - sumX * sumX;
    if (denominator === 0) return clampRank(Math.round(sumY / n));

    const slope = (n * sumXY - sumX * sumY) / denominator;
    const intercept = (sumY - slope * sumX) / n;
    const predicted = Math.round(slope * targetGPA + intercept);
    return clampRank(predicted);
  };

  /** No rank is better than 1st, or worse than last in the class. */
  const clampRank = (rank: number) => {
    if (!Number.isFinite(rank)) return null;
    const floored = Math.max(1, rank);
    return classSize && classSize > 0 ? Math.min(floored, classSize) : floored;
  };

  // The persisted shape stays numeric (`{ gpa: number | null, rank: number | null }`)
  // so older installs and the web app keep reading it; the raw text lives only
  // in component state.
  const persistRankPoints = (points: RankPoint[]) => {
    changeUserData(
      'rankDataPoints',
      points.map((p) => {
        const gpa = parseFloat(p.gpa);
        const rank = parseInt(p.rank, 10);
        return {
          gpa: Number.isFinite(gpa) ? gpa : null,
          rank: Number.isFinite(rank) ? rank : null,
        };
      })
    );
  };

  // Each handler computes the next list and then calls `setRankPoints` with it,
  // rather than persisting from inside a `setRankPoints(prev => ...)` updater —
  // updaters must be pure, and React may run them twice.
  const updateRankPoint = (pointId: number, field: 'gpa' | 'rank', value: string) => {
    const updated = rankPoints.map((p) => (p.id === pointId ? { ...p, [field]: value } : p));
    setRankPoints(updated);
    persistRankPoints(updated);
  };

  const addRankPoint = () => {
    const updated = [...rankPoints, { id: nextRankId.current, gpa: '', rank: '' }];
    nextRankId.current += 1;
    setRankPoints(updated);
    persistRankPoints(updated);
  };

  const deleteRankPoint = (pointId: number) => {
    const updated = rankPoints.filter((p) => p.id !== pointId);
    setRankPoints(updated);
    persistRankPoints(updated);
  };

  // `userGPANum ? ...` treated a GPA of 0 as "not entered".
  const parsedUserGPA = parseFloat(userRankGPA);
  const userGPANum = Number.isFinite(parsedUserGPA) ? parsedUserGPA : null;
  const predictedRank = userGPANum !== null ? predictRank(userGPANum) : null;

  return (
    <View className="flex-1 bg-screen">
      <ScreenHeader title="Rank Calculator" />

      {loading && (
        <View className="flex-1 items-center justify-center gap-3">
          <Spinner size="large" />
          <Text className="text-muted-foreground">Loading transcript...</Text>
        </View>
      )}

      {!loading && (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 16 }}
          className="flex-1">
          <View className="flex-row gap-3">
            <StatCard
              label="Current Rank"
              value={currentRank && classSize ? `${currentRank} / ${classSize}` : '— / —'}
              colorClass="border-amber-300 bg-amber-100 dark:border-amber-700 dark:bg-amber-950"
            />
            <StatCard
              label="Predicted Rank"
              value={predictedRank !== null && classSize ? `${predictedRank} / ${classSize}` : '—'}
              colorClass="border-orange-300 bg-orange-100 dark:border-orange-700 dark:bg-orange-950">
              {predictedRank !== null && currentRank !== null && (
                <DiffChip value={predictedRank - currentRank} />
              )}
            </StatCard>
          </View>

          <Text className="text-sm text-muted-foreground">
            Disclaimer: this calculator does not account for repeated ranks and is just a linear
            regression. You'll need 10+ data points for accurate results.
          </Text>

          <View className="gap-2">
            <Text className="text-sm font-medium">Known GPAs and ranks</Text>
            {rankPoints.map((point) => (
              <View key={point.id} className="flex-row items-center gap-2">
                <Input
                  value={point.gpa}
                  onChangeText={(v) => updateRankPoint(point.id, 'gpa', v)}
                  placeholder="3.8"
                  keyboardType="decimal-pad"
                  className="h-9 flex-1"
                />
                <Input
                  value={point.rank}
                  onChangeText={(v) => updateRankPoint(point.id, 'rank', v)}
                  placeholder="15"
                  keyboardType="number-pad"
                  className="h-9 flex-1"
                />
                {rankPoints.length > 1 && (
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-9 w-9"
                    onPress={() => deleteRankPoint(point.id)}>
                    <Icon as={Trash2} className="size-4 text-destructive" />
                  </Button>
                )}
              </View>
            ))}
            <Button variant="outline" size="sm" onPress={addRankPoint}>
              <Icon as={Plus} className="size-4" />
              <Text>Add Data Point</Text>
            </Button>
          </View>

          <View className="gap-2 border-t border-border pt-3">
            <Text className="text-sm font-medium">Your GPA</Text>
            <View className="flex-row items-center gap-2">
              <Input
                value={userRankGPA}
                onChangeText={setUserRankGPA}
                placeholder="Enter your GPA"
                keyboardType="decimal-pad"
                className="h-9 flex-1"
              />
              {transcriptGPA !== null && (
                <Button
                  size="icon"
                  variant="outline"
                  className="h-9 w-9"
                  onPress={() => setUserRankGPA(transcriptGPA.toFixed(4))}>
                  <Icon as={Paperclip} className="size-4" />
                </Button>
              )}
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}
