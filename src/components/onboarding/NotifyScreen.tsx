import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { Colors } from '../../design-tokens/colors';
import { Typography } from '../../design-tokens/typography';
import { TimeOfDay, TIMES, windowStartLabel } from '../../data/rituals';
import type { NotifyScreenProps } from './types';
import { Radius } from '../../design-tokens/spacing';

// Times are derived, never written down here: this screen promised 13:00 and
// 19:30 while the scheduler fired at 12:00 and 19:00.
const NUDGE_TIMES = [
  ['morning', 'Morning, the day is yours'],
  ['afternoon', 'Afternoon, a pause'],
  ['evening', 'Wind-down begins'],
] as const satisfies ReadonlyArray<readonly [TimeOfDay, string]>;

const ALL_WINDOWS = new Set<TimeOfDay>(['morning', 'afternoon', 'evening']);

export function NotifyScreen({
  enabledWindows = ALL_WINDOWS,
  firstRitualName = 'a glass of water',
  heroRef,
}: NotifyScreenProps) {
  const firstWindow = [...enabledWindows][0] ?? 'morning';
  const chosenNudges = NUDGE_TIMES.filter(([window]) => enabledWindows.has(window));

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text ref={heroRef} accessibilityRole="header" style={styles.heroText}>Would a gentle reminder help<Text style={{ color: Colors.accent }}>?</Text></Text>
      <Text style={styles.subheadline}>
        One quiet nudge when your ritual's window begins. Nothing to chase, and you can turn it off anytime.
      </Text>
      <View style={styles.notifyStack}>
        <View style={[styles.notifyCard, styles.notifyCardBack2]} />
        <View style={[styles.notifyCard, styles.notifyCardBack1]} />
        <View style={[styles.notifyCard, styles.notifyCardFront]}>
          <View style={styles.notifyIcon}><View style={styles.notifySun} /></View>
          <View style={{ flex: 1 }}>
            <View style={styles.notifyTitleRow}>
              <Text style={[styles.notifyTitle, styles.notifyTitleShrink]}>Simple Rituals</Text>
              <Text style={styles.notifyTime}>now</Text>
            </View>
            <Text style={styles.notifyHeadline}>{TIMES[firstWindow].label} begins gently.</Text>
            <Text style={styles.notifyBody}>{firstRitualName} is waiting for you.</Text>
          </View>
        </View>
      </View>
      <View style={styles.notifyList}>
        {chosenNudges.map(([window, copy], i) => (
          <View key={window} style={[styles.notifyRow, i < chosenNudges.length - 1 && { borderBottomWidth: 1, borderBottomColor: Colors.hairline }]}>
            <View style={styles.notifyDot} />
            <Text style={[Typography.caption, { color: Colors.textTertiary, fontStyle: 'italic', flex: 1 }]}>{copy}</Text>
            <Text style={[Typography.captionBold, { color: Colors.textMuted }]}>{windowStartLabel(window)}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: 32, paddingTop: 18, paddingBottom: 24 },
  heroText: { fontFamily: Typography.largeTitle.fontFamily, fontSize: 36, lineHeight: 41, color: Colors.textPrimary, letterSpacing: -0.4 },
  subheadline: { ...Typography.subheadline, marginTop: 12, color: Colors.textTertiary },
  // The front card sits in layout flow so it grows with its text; the back cards stretch
  // behind it and peek out below (goodparts-2tz).
  notifyStack: { marginTop: 28, paddingBottom: 24 },
  notifyCard: { marginHorizontal: 6, borderRadius: Radius.lg, borderWidth: 0.5, borderColor: Colors.hairline },
  notifyCardBack2: { position: 'absolute', left: 6, right: 6, marginHorizontal: 0, top: 40, bottom: 0, backgroundColor: 'rgba(255,255,255,0.45)', opacity: 0.6, transform: [{ scale: 0.94 }] },
  notifyCardBack1: { position: 'absolute', left: 6, right: 6, marginHorizontal: 0, top: 18, bottom: 12, backgroundColor: 'rgba(255,255,255,0.65)', opacity: 0.8, transform: [{ scale: 0.97 }] },
  notifyCardFront: { padding: 14, backgroundColor: 'rgba(255,255,255,0.85)', flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  notifyIcon: { width: 38, height: 38, borderRadius: Radius.sm, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  notifySun: { width: 14, height: 14, borderRadius: Radius.pill, backgroundColor: Colors.cream },
  notifyTitle: { fontFamily: Typography.captionBold.fontFamily, fontSize: 13, fontWeight: '600', color: '#1A1A1A' },
  notifyTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', columnGap: 8 },
  notifyTitleShrink: { flexShrink: 1 },
  notifyTime: { fontFamily: Typography.caption.fontFamily, fontSize: 11, color: Colors.textMuted },
  notifyHeadline: { fontFamily: Typography.body.fontFamily, fontSize: 14, color: '#1A1A1A', marginTop: 2 },
  notifyBody: { fontFamily: Typography.caption.fontFamily, fontSize: 13, color: Colors.textTertiary, marginTop: 1 },
  notifyList: { marginTop: 20, padding: 16, borderRadius: Radius.md, backgroundColor: 'rgba(255,253,250,0.55)', borderWidth: 0.5, borderColor: Colors.hairline },
  notifyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  notifyDot: { width: 6, height: 6, borderRadius: Radius.pill, backgroundColor: Colors.accent },
});
