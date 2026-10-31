import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { CHROME_MAX_FONT_SCALE, Typography } from '../design-tokens/typography';
import { Radius } from '../design-tokens/spacing';
import { Glow } from '../design-tokens/elevation';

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
        <Text style={[Typography.bodyMedium, styles.beginText]}>Complete ritual</Text>
        <Text maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={{ color: Colors.white, fontSize: 16, marginLeft: 8 }}>✓</Text>
      </Touchable>
      {onSkip ? (
        <Touchable
          style={styles.skipBtn}
          onPress={onSkip}
          accessibilityRole="button"
          accessibilityLabel="Postpone ritual"
        accessibilityState={{}}>
          <Text maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={{ fontSize: 18, color: Colors.textSecondary }}>⏱</Text>
        </Touchable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ctaRow: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 18 },
  beginBtn: {
    ...Glow.button,
    flex: 1, minHeight: 48, paddingVertical: 12, paddingHorizontal: 16, borderRadius: Radius.pill,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: Colors.accent,
  },
  beginText: { color: Colors.white, fontSize: 14, flexShrink: 1, textAlign: 'center' },
  skipBtn: {
    width: 48, height: 48, borderRadius: Radius.pill,
    borderWidth: 1, borderColor: 'rgba(30,30,30,0.12)',
    backgroundColor: 'rgba(255,255,255,0.5)',
    alignItems: 'center', justifyContent: 'center',
  },
});
