import { GlassView } from '@/components/ui/glass-card';
import { AssignmentCard } from '@/components/custom/assignment-card';
import { GradeStatsRow, RingCard } from '@/components/custom/grade-stats';
import { Slider } from '@/components/ui/slider';
import { Text } from '@/components/ui/text';
import type { CourseHistoryEntry } from '@/lib/use-course-history';
import * as React from 'react';
import { View } from 'react-native';
import { formatDecimal } from '@/lib/grade-display';

export function TimeTravelContent({ history }: { history: CourseHistoryEntry[] }) {
  const [sliderValue, setSliderValue] = React.useState(Math.max(0, history.length - 1));

  const [prevHistory, setPrevHistory] = React.useState(history);
  if (history !== prevHistory) {
    setPrevHistory(history);
    setSliderValue(Math.max(0, history.length - 1));
  }

  const displayedGrade = history[sliderValue] ?? null;

  const displayedDate = React.useMemo(() => {
    if (!displayedGrade) return null;
    return new Date(displayedGrade.loadedAt).toLocaleString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  }, [displayedGrade]);

  if (history.length === 0) {
    return (
      <Text className="text-muted-foreground text-center py-6">
        No history data available for this course
      </Text>
    );
  }

  return (
    <View className="py-6 gap-4">
      <GlassView className="rounded-lg border border-panel-border bg-card p-4">
        <Text className="text-center text-sm font-medium mb-3">
          {history.length > 1 ? displayedDate || 'Drag the slider to view a date' : `Viewing: ${displayedDate}`}
        </Text>
        <Slider
          value={[sliderValue]}
          onValueChange={(v) => setSliderValue(v[0])}
          min={0}
          max={Math.max(0, history.length - 1)}
          step={1}
          disabled={history.length <= 1}
          className="w-full"
        />
        {history.length > 1 && (
          <View className="flex-row justify-between mt-2">
            <Text className="text-xs text-muted-foreground">
              {new Date(history[0].loadedAt).toLocaleDateString()}
            </Text>
            <Text className="text-xs text-muted-foreground">
              {new Date(history[history.length - 1].loadedAt).toLocaleDateString()}
            </Text>
          </View>
        )}
      </GlassView>

      {displayedGrade && sliderValue < history.length - 1 && (() => {
        const latest = history[history.length - 1];
        const from = parseFloat(String(displayedGrade.average));
        const to = parseFloat(String(latest.average));
        const seen = new Set((displayedGrade.scores || []).map((s: any) => `${s.name}|${s.dateDue}`));
        const added = (latest.scores || []).filter((s: any) => !seen.has(`${s.name}|${s.dateDue}`)).length;
        const delta = Number.isFinite(from) && Number.isFinite(to) ? to - from : null;
        return (
          <View className="rounded-lg bg-muted p-3">
            <Text className="text-sm">
              Since then:{' '}
              {delta !== null ? (
                <Text className={`text-sm font-semibold ${delta > 0 ? 'text-green-600' : delta < 0 ? 'text-red-600' : ''}`}>
                  {delta > 0 ? '+' : ''}
                  {delta.toFixed(2)} (now {formatDecimal(to)})
                </Text>
              ) : (
                'average unavailable'
              )}
              {added > 0 ? ` · ${added} new assignment${added === 1 ? '' : 's'}` : ''}
            </Text>
          </View>
        );
      })()}

      {displayedGrade && (
        <>
          <GradeStatsRow
            ring={<RingCard grade={parseFloat(String(displayedGrade.average)) || 0} />}
            categories={displayedGrade.categories ?? {}}
          />

          {displayedGrade.scores && displayedGrade.scores.length > 0 && (
            <View>
              <Text className="text-lg font-semibold mb-3">Assignments</Text>
              <View className="gap-2">
                {displayedGrade.scores.map((score: any, idx: number) => (
                  <AssignmentCard key={idx} score={score} />
                ))}
              </View>
            </View>
          )}
        </>
      )}
    </View>
  );
}
