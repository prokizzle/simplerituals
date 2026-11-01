import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { CheckView } from './CheckView';
import { Ritual } from '../data/rituals';

// The row holds the check's 48x48 hit area: its padding covers CHECK_HIT_SLOP on three sides and
// the gap to the detail button covers the fourth, so the two targets meet without overlapping.
// The gap grew 4pt (14 → 18) for that; the ring did not move.
export const ROW_PADDING = { vertical: 14, horizontal: 4 } as const;
export const ROW_GAP = 18;

interface RitualRowProps {
  ritual: Ritual;
  accent?: string;
  isLast: boolean;
  onToggle: () => void;
  onOpenDetail: () => void;
}

export function RitualRow({
  ritual,
  accent = Colors.accent,
  isLast,
  onToggle,
  onOpenDetail,
}: RitualRowProps) {
  const isDone = ritual.done;

  return (
    <View style={[styles.row, isLast && styles.lastRow]}>
      {/* No dimming for Won't: at any lower opacity the ring falls under 3:1. The tier's header
          already marks the section as parked. */}
      <CheckView
        checked={isDone}
        accent={accent}
        onToggle={onToggle}
        label={ritual.n}
      />
      <Touchable
        style={styles.content}
        onPress={onOpenDetail}
        accessibilityRole="button"
        accessibilityLabel={`View details for ${ritual.n}`}
        accessibilityHint="Opens ritual details"
      accessibilityState={{}}>
        <View style={styles.titleColumn}>
          <Text
            style={[
              Typography.ritualRowTitle,
              isDone && styles.doneText,
            ]}
            numberOfLines={2}
          >
            {ritual.n}
          </Text>
          {ritual.sub ? <Text style={Typography.ritualRowSubtitle}>{ritual.sub}</Text> : null}
        </View>
        {ritual.t ? <Text style={Typography.ritualRowTime}>{ritual.t}</Text> : null}
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ROW_GAP,
    paddingVertical: ROW_PADDING.vertical,
    paddingHorizontal: ROW_PADDING.horizontal,
    borderBottomWidth: 1,
    borderBottomColor: Colors.hairline,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  content: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  titleColumn: {
    flex: 1,
    minWidth: 0,
  },
  doneText: {
    color: Colors.textMuted,
    textDecorationLine: 'line-through',
    textDecorationColor: Colors.textMuted,
  },
});
