import { Text } from '@/components/ui/text';
import { useAppSettings } from '@/lib/app-settings';
import { formatGrade } from '@/lib/grade-display';
import { usePrimaryColor } from '@/lib/use-primary-color';
import * as React from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

export function GradeRing({
  grade,
  size = 128,
  /** Secondary label under the grade — "Overall" normally, or "From" when
   *  showing a what-if projection against the original grade. */
  label = 'Overall',
  /** When set (what-if mode), renders the original grade below the label,
   *  mirroring web's RingGradeStat `whatifGrade`. */
  fromGrade,
}: {
  grade: number;
  size?: number;
  label?: string;
  fromGrade?: number;
}) {
  const { numberDisplay } = useAppSettings();
  // Same proportions as the web app's ProgressCircle (a 2-unit stroke on a
  // 20-unit box, filling completely at 101.25%).
  const strokeWidth = size / 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(Math.max(grade, 0), 101.25) / 101.25;
  const offset = circumference * (1 - progress);

  const displayGrade = formatGrade(grade, numberDisplay);
  const displayFromGrade = fromGrade !== undefined ? formatGrade(fromGrade, numberDisplay) : undefined;

  const strokeColor = usePrimaryColor();

  return (
    <View className="items-center justify-center" style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          fill="none"
          opacity={0.2}
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={offset}
          strokeLinecap="round"
          // Start the arc at 12 o'clock. Not `rotation`/`origin`: on web those emit
          // an invalid `transform-origin` DOM property.
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View className="items-center">
        <Text className="text-3xl font-medium leading-9 text-primary">{displayGrade}</Text>
        <Text className="text-sm font-medium leading-5 text-muted-foreground">{label}</Text>
        {displayFromGrade !== undefined && (
          <Text className="text-lg font-medium leading-6 text-primary">{displayFromGrade}</Text>
        )}
      </View>
    </View>
  );
}
