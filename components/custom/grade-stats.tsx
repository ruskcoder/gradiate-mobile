import { GlassView } from '@/components/ui/glass-card';
import { CategoryCard, type CategoryCardData } from '@/components/custom/category-card';
import { GradeRing } from '@/components/custom/grade-ring';
import * as React from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';

// Laid out like the web app's RingGradeStat / CategoryGradeList, scaled down for
// a phone: a square ring card beside two rows of category cards that together
// are exactly as tall as it is.
const CELL_HEIGHT = 76;
const CELL_GAP = 8;
const RING_CARD_SIZE = CELL_HEIGHT * 2 + CELL_GAP;
const RING_SIZE = 128;
const GAP = 12;
const MIN_COLUMN_WIDTH = 150;
const MAX_COLUMN_WIDTH = 300;
const SCREEN_PADDING = 16;

/** The overall grade ring in its square card. */
export function RingCard(props: Omit<React.ComponentProps<typeof GradeRing>, 'size'>) {
  return (
    <GlassView
      style={{ width: RING_CARD_SIZE, height: RING_CARD_SIZE }}
      className="border-border bg-card items-center justify-center rounded-md border">
      <GradeRing {...props} size={RING_SIZE} />
    </GlassView>
  );
}

/**
 * A horizontally scrolling row: an optional ring card, then category cards
 * stacked two to a column. Columns share the leftover width, within 150-300px.
 */
export function GradeStatsRow({
  ring,
  categories,
  leading,
  inset = 0,
}: {
  ring?: React.ReactNode;
  categories: Record<string, CategoryCardData>;
  /** An extra cell before the first category (What If's "Add" button). */
  leading?: React.ReactNode;
  /** Horizontal space taken by a surrounding card, beyond the screen padding. */
  inset?: number;
}) {
  const { width: windowWidth } = useWindowDimensions();

  const cells = Object.entries(categories).map(([name, data]) => ({
    key: `category:${name}`,
    node: <CategoryCard name={name} data={data} />,
  }));
  if (leading) cells.unshift({ key: 'leading', node: <>{leading}</> });

  const columns: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += 2) columns.push(cells.slice(i, i + 2));

  const available = windowWidth - SCREEN_PADDING * 2 - inset - (ring ? RING_CARD_SIZE + GAP : 0);
  const columnWidth = Math.min(
    MAX_COLUMN_WIDTH,
    Math.max(
      MIN_COLUMN_WIDTH,
      (available - GAP * (columns.length - 1)) / Math.max(1, columns.length)
    )
  );

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      // Without this, web lets the row grow to fill a tall parent.
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: GAP }}>
      {ring}
      {columns.map((column) => (
        <View key={column[0].key} style={{ width: columnWidth, gap: CELL_GAP }}>
          {column.map(({ key, node }) => (
            <View key={key} style={{ height: CELL_HEIGHT }}>
              {node}
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}
