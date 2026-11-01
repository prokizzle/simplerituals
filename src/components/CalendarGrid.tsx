import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  useWindowDimensions
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { CHROME_MAX_FONT_SCALE, Typography } from '../design-tokens/typography';
import { getDayStatus, type CompletionStatus } from '../utils/dateUtils';
import { HitTarget, Radius } from '../design-tokens/spacing';
import { CALENDAR_BLEED, CALENDAR_COLUMNS, CALENDAR_GAP, calendarLayout } from './calendarLayout';

const COLUMNS = CALENDAR_COLUMNS;
const GAP = CALENDAR_GAP;

/** Rows of seven, the last padded with blanks, so flex cells share each row's width exactly. */
function weeks(cells: Array<number | null>): Array<Array<number | null>> {
  const rows: Array<Array<number | null>> = [];
  for (let i = 0; i < cells.length; i += COLUMNS) {
    const row = cells.slice(i, i + COLUMNS);
    while (row.length < COLUMNS) row.push(null);
    rows.push(row);
  }
  return rows;
}

interface CalendarGridProps {
  year: number;
  month: number;
  cells: Array<number | null>;
  selected: { y: number; m: number; d: number };
  onSelect: (d: number) => void;
  completionData?: Record<string, CompletionStatus>;
}

export function CalendarGrid({ year, month, cells, selected, onSelect, completionData }: CalendarGridProps) {
  // The slop and the row padding follow the window width, so a 320dp window's cells still reach
  // 48dp (calendarLayout).
  const layout = calendarLayout(useWindowDimensions().width);
  const hitSlop = { top: 0, bottom: 0, left: layout.slop, right: layout.slop };
  const rowPadding = { paddingHorizontal: layout.rowPadding };
  return (
    <>
      <View style={styles.bleed}>
        <View style={[styles.weekdayRow, rowPadding]}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <Text key={i} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={styles.weekday}>{d}</Text>
          ))}
        </View>
        <View style={styles.calGrid}>
          {weeks(cells).map((week) => (
            <View key={`week-${week.find((d) => d !== null) ?? 0}`} style={[styles.week, rowPadding]}>
              {week.map((d, i) => {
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
                    hitSlop={hitSlop}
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
          ))}
        </View>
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
  bleed: { marginHorizontal: -CALENDAR_BLEED },
  weekdayRow: { flexDirection: 'row', gap: GAP, marginBottom: GAP },
  weekday: { flex: 1, textAlign: 'center', fontFamily: Typography.captionBold.fontFamily, fontSize: 10, fontWeight: '700', color: Colors.textMuted },
  calGrid: { gap: GAP },
  week: { flexDirection: 'row', gap: GAP },
  // flex, not a percentage: 13.5% plus the gaps overran a narrow screen and wrapped the seventh
  // column. minHeight, not aspectRatio, is what makes the cell 48dp tall on a 360dp phone. Every
  // cell carries today's border width, transparent, so today's outline moves no number.
  calCell: { flex: 1, minHeight: HitTarget.android, aspectRatio: 1, borderRadius: Radius.sm, borderWidth: 1.5, borderColor: Colors.transparent, alignItems: 'center', justifyContent: 'center', gap: 3 },
  calCellToday: { borderColor: Colors.accent },
  calDay: { fontFamily: Typography.body.fontFamily, fontSize: 12.5, fontWeight: '600', color: '#1A1A1A' },
  calDot: { width: 6, height: 6, borderRadius: Radius.pill },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 8, marginTop: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontFamily: Typography.caption.fontFamily, fontSize: 10.5, fontWeight: '600', color: Colors.textMuted },
});
