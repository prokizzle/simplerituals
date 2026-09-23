import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';

interface RitualCTARowProps {
  onBegin: () => void;
  onSkip: () => void;
}

export function RitualCTARow({ onBegin, onSkip }: RitualCTARowProps) {
  return (
    <View style={styles.ctaRow}>
      <TouchableOpacity
        style={styles.beginBtn}
        onPress={onBegin}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Complete ritual"
      >
        <Text style={[Typography.bodyMedium, { color: Colors.white, fontSize: 14 }]}>Complete ritual</Text>
        <Text style={{ color: Colors.white, fontSize: 16, marginLeft: 8 }}>✓</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.skipBtn}
        onPress={onSkip}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Postpone ritual"
      >
        <Text style={{ fontSize: 18, color: 'rgba(30,30,30,0.6)' }}>⏱</Text>
      </TouchableOpacity>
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
