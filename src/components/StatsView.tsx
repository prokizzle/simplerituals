import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { useRitualStore } from '../store/ritualStore';
import { getTodayId } from '../utils/ritualUtils';
import { buildHeatmap, keptStats, type HeatmapCell } from '../utils/statsUtils';
import { Radius } from '../design-tokens/spacing';

const HEAT_WEEKS = 5;

function chunk(cells: HeatmapCell[], size: number): HeatmapCell[][] {
  const rows: HeatmapCell[][] = [];
  for (let i = 0; i < cells.length; i += size) rows.push(cells.slice(i, i + size));
  return rows;
}

function heatCellStyle(status: HeatmapCell['status']) {
  switch (status) {
    case 'today':
      return [styles.heatCell, styles.heatToday];
    case 'kept':
      return [styles.heatCell, styles.heatKept];
    case 'missed':
      return [styles.heatCell, styles.heatMissed];
    default:
      return [styles.heatCell, styles.heatUnknown];
  }
}

export function StatsView() {
  const insets = useSafeAreaInsets();
  const completions = useRitualStore((s) => s.completions);
  const todayId = getTodayId();

  const hasHistory = Object.keys(completions).length > 0;
  const stats = keptStats(completions, todayId);
  const heatRows = chunk(buildHeatmap(completions, todayId, HEAT_WEEKS), 7);

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[Typography.sectionEyebrow, { color: Colors.textMuted }]}>Stats</Text>
          <Text style={Typography.largeTitle}>What repeats<Text style={{ color: Colors.accent }}>,</Text> reveals</Text>
        </View>

        {!hasHistory ? (
          <View style={styles.card}>
            <Text style={Typography.title2}>Your story starts today<Text style={{ color: Colors.accent }}>.</Text></Text>
            <Text style={[Typography.subheadline, { marginTop: 8, color: Colors.textMuted }]}>
              Keep a ritual and your kept-rate and history will appear here.
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <View style={styles.cardRow}>
                <View style={styles.arcContainer}>
                  <View style={styles.arcRing}>
                    <Text style={styles.arcNumber}>{stats.pct}</Text>
                    <Text style={styles.arcPercent}>%</Text>
                  </View>
                  <Text style={[Typography.caption, { color: Colors.textMuted, letterSpacing: 2, marginTop: 2 }]}>KEPT</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={Typography.title2}>
                    {stats.keptDays} of {stats.totalDays} day{stats.totalDays === 1 ? '' : 's'} kept since you began<Text style={{ color: Colors.accent }}>.</Text>
                  </Text>
                </View>
              </View>
            </View>

            <View style={[styles.sectionHeader, { marginTop: 8 }]}><Text style={Typography.sectionEyebrow}>LAST FIVE WEEKS</Text></View>
            <View style={styles.heatmapCard}>
              {heatRows.map((row, ri) => (
                <View key={ri} style={styles.heatRow}>
                  {row.map((cell) => (
                    <View key={cell.dateId} style={heatCellStyle(cell.status)} />
                  ))}
                </View>
              ))}
            </View>
          </>
        )}

        <Text style={[Typography.title2, { textAlign: 'center', marginTop: 24, color: Colors.textSecondary, fontStyle: 'italic' }]}>"Long enough, and the small things become a person."</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.cream },
  header: { paddingHorizontal: 24, paddingBottom: 16 },
  card: { marginHorizontal: 18, padding: 20, borderRadius: Radius.lg, backgroundColor: '#fff', borderWidth: 0.5, borderColor: Colors.hairline, marginBottom: 16 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  arcContainer: { alignItems: 'center' },
  arcRing: { width: 90, height: 90, borderRadius: Radius.pill, borderWidth: 8, borderColor: 'rgba(30,30,30,0.08)', alignItems: 'center', justifyContent: 'center' },
  arcNumber: { fontFamily: Typography.count.fontFamily, fontSize: 34, color: '#1A1A1A' },
  arcPercent: { fontFamily: Typography.caption.fontFamily, fontSize: 13, color: Colors.textMuted },
  sectionHeader: { paddingHorizontal: 22, paddingBottom: 10, paddingTop: 8 },
  heatmapCard: { marginHorizontal: 18, padding: 18, borderRadius: Radius.lg, backgroundColor: '#fff', borderWidth: 0.5, borderColor: Colors.hairline },
  heatRow: { flexDirection: 'row', gap: 6, marginBottom: 6 },
  heatCell: { flex: 1, aspectRatio: 1, borderRadius: Radius.xs },
  heatKept: { backgroundColor: Colors.accent, opacity: 0.85 },
  heatMissed: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(30,30,30,0.18)' },
  heatToday: { borderWidth: 1.5, borderColor: Colors.accent, backgroundColor: Colors.accent + '10' },
  heatUnknown: { backgroundColor: 'rgba(30,30,30,0.04)' },
});
