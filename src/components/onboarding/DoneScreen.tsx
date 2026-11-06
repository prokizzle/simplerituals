import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { Colors } from '../../design-tokens/colors';
import { CHROME_MAX_FONT_SCALE, Typography } from '../../design-tokens/typography';
import { TIERS, TIMES } from '../../data/rituals';
import type { DoneScreenProps } from './types';
import { Radius } from '../../design-tokens/spacing';

const DEFAULT_PREVIEW: NonNullable<DoneScreenProps['preview']> = {
  sourceName: 'Slow Morning',
  window: 'morning',
  rituals: [
    { n: 'Glass of water', sub: 'on waking', t: '06:45', tier: 'must' },
    { n: 'Ten slow breaths', sub: 'before the phone', t: '07:00', tier: 'must' },
    { n: 'Make the bed', sub: '', t: '07:30', tier: 'should' },
    { n: 'Step outside', sub: 'light on the face', t: '08:00', tier: 'should' },
  ],
};

function countCopy(count: number): string {
  const words: Record<number, string> = { 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four' };
  return words[count] ?? String(count);
}

export function DoneScreen({ preview = DEFAULT_PREVIEW, heroRef }: DoneScreenProps) {
  const firstName = preview.rituals[0]?.n;
  const firstTime = preview.rituals.find((ritual) => ritual.t)?.t;
  const windowLabel = TIMES[preview.window].label;
  const count = preview.rituals.length;

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text ref={heroRef} accessibilityRole="header" style={styles.heroText}>
        {count === 1 && firstName
          ? `${firstName} is ready`
          : `${preview.sourceName} is ready`}
        <Text style={{ color: Colors.accent }}>.</Text>
      </Text>
      <Text style={styles.subheadline}>
        {firstTime
          ? `${countCopy(count)} ${count === 1 ? 'ritual' : 'rituals'} will meet you ${windowLabel.toLowerCase()} at ${firstTime}.`
          : `${countCopy(count)} ${count === 1 ? 'ritual' : 'rituals'} will meet you in your ${windowLabel.toLowerCase()} window.`}
      </Text>

      <View style={styles.preview}>
        <View style={styles.previewHeader}>
          <Text style={[styles.eyebrow, styles.previewEyebrow]}>{windowLabel.toUpperCase()} · TOMORROW</Text>
          <Text style={styles.count}>0<Text style={styles.denominator}>/{count}</Text></Text>
        </View>
        <View style={styles.progressRow}>
          {preview.rituals.map((ritual, index) => (
            <View key={`${ritual.n}-${index}`} style={styles.progressSegment} />
          ))}
        </View>
        {preview.rituals.map((ritual, index) => (
          <View
            key={`${ritual.n}-${index}`}
            style={[styles.ritualRow, index < count - 1 && styles.ritualDivider]}
          >
            <View style={styles.check} />
            <Text maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={styles.mark} accessibilityLabel={TIERS[ritual.tier].label}>{TIERS[ritual.tier].mark}</Text>
            <View style={styles.ritualCopy}>
              <Text style={styles.ritualName}>{ritual.n}</Text>
              {!!ritual.sub && <Text style={styles.ritualSub}>{ritual.sub}</Text>}
            </View>
            {!!ritual.t && <Text style={styles.ritualTime}>{ritual.t}</Text>}
          </View>
        ))}
      </View>

      <View style={{ flex: 1 }} />
      <Text style={styles.reassurance}>Start here. Change anything later.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: 32, paddingTop: 18, paddingBottom: 24 },
  eyebrow: { ...Typography.sectionEyebrow, color: Colors.textSecondary },
  heroText: { fontFamily: Typography.largeTitle.fontFamily, fontSize: 36, lineHeight: 41, color: Colors.textPrimary, letterSpacing: -0.4 },
  subheadline: { ...Typography.subheadline, marginTop: 12, color: Colors.textTertiary },
  preview: { marginTop: 28, padding: 18, borderRadius: Radius.md, backgroundColor: '#fff' },
  previewHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 },
  // The eyebrow wraps so the count stays inside the card at large text (goodparts-2tz).
  previewEyebrow: { flexShrink: 1, marginRight: 12 },
  count: { ...Typography.title2, color: Colors.accent },
  denominator: { opacity: 0.45, fontSize: 11 },
  progressRow: { flexDirection: 'row', gap: 3, marginBottom: 14 },
  progressSegment: { flex: 1, height: 3, borderRadius: Radius.pill, backgroundColor: 'rgba(30,30,30,0.08)' },
  ritualRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  ritualDivider: { borderBottomWidth: 1, borderBottomColor: Colors.hairline },
  check: { width: 22, height: 22, borderRadius: Radius.pill, borderWidth: 1.75, borderColor: 'rgba(30,30,30,0.25)' },
  mark: { fontSize: 14, color: Colors.accent, minWidth: 12, fontFamily: Typography.title3Serif.fontFamily },
  ritualCopy: { flex: 1 },
  ritualName: { ...Typography.bodyMedium, fontSize: 14, color: '#1A1A1A' },
  ritualSub: { ...Typography.caption, color: Colors.textSecondary, fontStyle: 'italic' },
  ritualTime: { ...Typography.captionBold, color: Colors.textSecondary },
  reassurance: { ...Typography.caption, color: Colors.textSecondary, textAlign: 'center' },
});
