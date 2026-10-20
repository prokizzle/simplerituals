import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { MONTHS, WEEKDAYS, type DayStatus } from '../utils/dateUtils';
import { Radius } from '../design-tokens/spacing';

interface DayDetailCardProps {
  selected: { y: number; m: number; d: number };
  status: DayStatus;
}

// Per-ritual history IS persisted — each completion doc carries `completedIds`
// (see src/firebase/writes.ts). What is missing is a way to resolve those ids
// back to names: ritual definitions are not versioned, so an id completed months
// ago may since have been renamed or deleted. This card therefore reports the
// verified day-level status only, rather than a list that could name the wrong
// ritual or silently drop deleted ones.
const DETAIL_COPY: Record<DayStatus, { h: string; s: string }> = {
  today:   { h: 'Today, in motion.',     s: 'The day is still unfolding.' },
  kept:    { h: 'Kept.',                 s: 'You completed at least one ritual.' },
  missed:  { h: 'A gap here.',           s: 'No ritual was marked complete.' },
  future:  { h: 'Not yet.',              s: 'This day is still ahead.' },
  unknown: { h: 'No record.',            s: 'Nothing was tracked on this day.' },
};

export function DayDetailCard({ selected, status }: DayDetailCardProps) {
  const detail = DETAIL_COPY[status];

  return (
    <View style={styles.detailCard}>
      <Text style={[Typography.sectionEyebrow, { color: Colors.textMuted }]}>
        {WEEKDAYS[new Date(selected.y, selected.m, selected.d).getDay()]} · {MONTHS[selected.m].slice(0, 3)} {selected.d}
      </Text>
      <Text style={[Typography.title2, { fontSize: 24, marginTop: 6 }]}>{detail.h}</Text>
      <Text style={[Typography.subheadline, { marginTop: 6, color: Colors.textSecondary }]}>{detail.s}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  detailCard: { marginTop: 22, padding: 18, borderRadius: Radius.lg, backgroundColor: '#fff', borderWidth: 0.5, borderColor: Colors.hairline },
});
