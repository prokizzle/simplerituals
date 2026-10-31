import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { CHROME_MAX_FONT_SCALE, Typography } from '../design-tokens/typography';
import { getDayStatus, type CompletionStatus } from '../utils/dateUtils';
import { Radius } from '../design-tokens/spacing';

interface CalendarGridProps {
  year: number;
  month: number;
  cells: Array<number | null>;
  selected: { y: number; m: number; d: number };
  onSelect: (d: number) => void;
  completionData?: Record<string, CompletionStatus>;
}

export function CalendarGrid({ year, month, cells, selected, onSelect, completionData }: CalendarGridProps) {
  return (
    <>
      <View style={styles.weekdayRow}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <Text key={i} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={styles.weekday}>{d}</Text>
        ))}
      </View>
      <View style={styles.calGrid}>
        {cells.map((d, i) => {
          if (d === null) return <View key={i} style={styles.calCell} />;
          const st = getDayStatus(year, month, d, completionData);
          const isSel = selected.y === year && selected.m === month && selected.d === d;
          const isTodayCell = st === 'today';
          return (
            <Touchable
              key={i}
              style={[
                styles.calCell,
                isTodayCell && styles.calCellToday,
                isSel && { backgroundColor: Colors.accent + '16' },
              ]}
              onPress={() => onSelect(d)}
              accessibilityRole="button"
              accessibilityLabel={`${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}: ${st}`}
              accessibilityState={{ selected: isSel }}
            >
              {/* Seven fixed columns cannot widen, so the day numbers are capped (goodparts-2tz). */}
              <Text maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={[
                styles.calDay,
                st === 'future' && { color: Colors.textMuted },
                (isSel || isTodayCell) && { color: Colors.accentText },
              ]}>{d}</Text>
              <View style={{ height: 6, justifyContent: 'center' }}>
                {st === 'kept' && <View style={[styles.calDot, { backgroundColor: Colors.accent }]} />}
                {st === 'missed' && <View style={[styles.calDot, { borderWidth: 1.5, borderColor: 'rgba(30,30,30,0.35)', borderStyle: 'dashed' }]} />}
                {st === 'today' && <View style={[styles.calDot, { borderWidth: 1.5, borderColor: Colors.accent }]} />}
                {st === 'unknown' && <View style={[styles.calDot, { backgroundColor: 'rgba(30,30,30,0.12)' }]} />}
              </View>
            </Touchable>
          );
        })}
      </View>
      <View style={styles.legend}>
        <View style={styles.legendItem}><View style={[styles.calDot, { backgroundColor: Colors.accent }]} /><Text style={styles.legendText}>Kept</Text></View>
        <View style={styles.legendItem}><View style={[styles.calDot, { borderWidth: 1.5, borderColor: 'rgba(30,30,30,0.35)', borderStyle: 'dashed' }]} /><Text style={styles.legendText}>Missed</Text></View>
        <View style={styles.legendItem}><View style={[styles.calDot, { borderWidth: 1.5, borderColor: Colors.accent }]} /><Text style={styles.legendText}>Today</Text></View>
        <View style={styles.legendItem}><View style={[styles.calDot, { backgroundColor: 'rgba(30,30,30,0.12)' }]} /><Text style={styles.legendText}>No record</Text></View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  weekdayRow: { flexDirection: 'row', gap: 4, marginBottom: 4 },
  weekday: { flex: 1, textAlign: 'center', fontFamily: Typography.captionBold.fontFamily, fontSize: 10, fontWeight: '700', color: Colors.textMuted },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  calCell: { width: '13.5%', aspectRatio: 1, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', gap: 3 },
  calCellToday: { borderWidth: 1.5, borderColor: Colors.accent },
  calDay: { fontFamily: Typography.body.fontFamily, fontSize: 12.5, fontWeight: '600', color: '#1A1A1A' },
  calDot: { width: 6, height: 6, borderRadius: Radius.pill },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 8, marginTop: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontFamily: Typography.caption.fontFamily, fontSize: 10.5, fontWeight: '600', color: Colors.textMuted },
});
