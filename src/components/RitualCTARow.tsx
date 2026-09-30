import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';

interface RitualCTARowProps {
  onBegin: () => void;
  /** Omitted, the postpone control is not offered (the welcome-back hero, SIM-188). */
  onSkip?: () => void;
}

export function RitualCTARow({ onBegin, onSkip }: RitualCTARowProps) {
  return (
    <View style={styles.ctaRow}>
      <Touchable
        style={styles.beginBtn}
        onPress={onBegin}
        accessibilityRole="button"
        accessibilityLabel="Complete ritual"
      accessibilityState={{}}>
        <Text style={[Typography.bodyMedium, { color: Colors.white, fontSize: 14 }]}>Complete ritual</Text>
        <Text style={{ color: Colors.white, fontSize: 16, marginLeft: 8 }}>✓</Text>
      </Touchable>
      {onSkip ? (
        <Touchable
          style={styles.skipBtn}
          onPress={onSkip}
          accessibilityRole="button"
          accessibilityLabel="Postpone ritual"
        accessibilityState={{}}>
          <Text style={{ fontSize: 18, color: Colors.textSecondary }}>⏱</Text>
        </Touchable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ctaRow: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 18 },
  beginBtn: {
    flex: 1, height: 48, borderRadius: 999,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: Colors.accent,
    shadowColor: Colors.accent, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.28, shadowRadius: 8, elevation: 6,
  },
  skipBtn: {
    width: 48, height: 48, borderRadius: 24,
    borderWidth: 1, borderColor: 'rgba(30,30,30,0.12)',
    backgroundColor: 'rgba(255,255,255,0.5)',
    alignItems: 'center', justifyContent: 'center',
  },
});
