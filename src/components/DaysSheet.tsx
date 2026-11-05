import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Modal
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { HitTarget, Radius, Spacing } from '../design-tokens/spacing';
import { CHROME_MAX_FONT_SCALE, Typography } from '../design-tokens/typography';
import { MONTHS, getDayStatus, buildCalendarCells } from '../utils/dateUtils';
import { CalendarGrid } from './CalendarGrid';
import { DayDetailCard } from './DayDetailCard';
import { useRitualStore } from '../store/ritualStore';
import { getModalAnimationType, useReducedMotion } from '../hooks/useReducedMotion';
import { useScreenViewTelemetry } from '../analytics/useScreenViewTelemetry';

interface DaysSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function DaysSheet({ visible, onClose }: DaysSheetProps) {
  const today = new Date();
  const [view, setView] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [sel, setSel] = useState({ y: today.getFullYear(), m: today.getMonth(), d: today.getDate() });
  const reducedMotion = useReducedMotion();
  // Counted here, not by a caller: Today and Settings each own a way to open it (decision 035).
  useScreenViewTelemetry('calendar', visible);

  const moveMonth = (delta: number) => setView((v) => {
    let m = v.m + delta, y = v.y;
    if (m < 0) { m = 11; y--; }
    if (m > 11) { m = 0; y++; }
    return { y, m };
  });

  const completionData = useRitualStore((s) => s.completions);
  const cells = buildCalendarCells(view.y, view.m);
  const selStatus = getDayStatus(sel.y, sel.m, sel.d, completionData);

  return (
    <Modal
      visible={visible}
      animationType={getModalAnimationType(reducedMotion)}
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.surface }}>
        <View style={styles.handle} />
        <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
          <View style={styles.headerRow}>
            <Touchable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close calendar" accessibilityState={{}}>
              <Text style={{ fontSize: 16, color: Colors.textSecondary }}>✕</Text>
            </Touchable>
            <Text style={[Typography.sectionEyebrow, { color: Colors.textMuted }]}>YOUR DAYS</Text>
            <View style={styles.headerSpacer} />
          </View>

          <Text style={[Typography.title, { fontSize: 26 }]}>
            Look back<Text style={{ color: Colors.accent }}>,</Text> and plan ahead.
          </Text>

          <View style={styles.monthRow}>
            <Touchable
              onPress={() => moveMonth(-1)}
              style={styles.monthBtn}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              accessibilityState={{}}
            >
              <Text style={{ fontSize: 16, color: Colors.textSecondary }} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>‹</Text>
            </Touchable>
            <Text style={[Typography.title2, styles.monthTitle, { fontVariant: ['tabular-nums'] as any }]}>
              {MONTHS[view.m]} {view.y}
            </Text>
            <Touchable
              onPress={() => moveMonth(1)}
              style={styles.monthBtn}
              accessibilityRole="button"
              accessibilityLabel="Next month"
              accessibilityState={{}}
            >
              <Text style={{ fontSize: 16, color: Colors.textSecondary }} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>›</Text>
            </Touchable>
          </View>

          <CalendarGrid
            year={view.y}
            month={view.m}
            cells={cells}
            selected={sel}
            onSelect={(d) => setSel({ y: view.y, m: view.m, d })}
            completionData={completionData}
          />

          <DayDetailCard selected={sel} status={selStatus} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  handle: { width: 36, height: 5, borderRadius: Radius.pill, backgroundColor: 'rgba(30,30,30,0.15)', alignSelf: 'center', marginTop: 10 },
  body: { flex: 1 },
  // CalendarGrid sizes its columns from this inset, so it is a shared token, not a literal.
  bodyContent: { paddingHorizontal: Spacing.sheetHorizontalInset, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  closeBtn: {
    width: HitTarget.min,
    height: HitTarget.min,
    borderRadius: HitTarget.min / 2,
    backgroundColor: 'rgba(30,30,30,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSpacer: { width: HitTarget.min },
  monthRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 20 },
  // Shrinks and wraps between the month buttons so neither is pushed off-screen at large text (goodparts-2tz).
  monthTitle: { flexShrink: 1, textAlign: 'center', marginHorizontal: 8 },
  monthBtn: {
    width: HitTarget.min,
    height: HitTarget.min,
    borderRadius: HitTarget.min / 2,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0.5,
    borderColor: 'rgba(30,30,30,0.1)',
  },
});
