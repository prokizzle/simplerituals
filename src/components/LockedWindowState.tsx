import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { Radius, Spacing } from '../design-tokens/spacing';
import { Feather } from '@expo/vector-icons';

interface LockedWindowStateProps {
  windowLabel: string;
  windowCopy: string;
  onUnlock: () => void;
}

export function LockedWindowState({ windowLabel, windowCopy, onUnlock }: LockedWindowStateProps) {
  return (
    <View style={styles.card}>
      {/* No style opacity: even with solid accessible tokens, dimming the lock
          separately would quietly erase the contrast floor we now enforce in tests. */}
      <Feather name="lock" size={34} color={Colors.textMuted} />
      <Text style={[Typography.title2, { fontSize: 24, marginTop: 12 }]}>{windowLabel}</Text>
      <Text
        style={[
          Typography.subheadline,
          { color: Colors.textSecondary, fontStyle: 'italic', textAlign: 'center', marginTop: 8 },
        ]}
      >
        {windowCopy}
      </Text>
      <Touchable
        style={styles.cta}
        onPress={onUnlock}
        accessibilityRole="button"
        accessibilityLabel="Unlock your full day"
      accessibilityState={{}}>
        <Text style={[Typography.captionBold, { color: Colors.white }]}>Unlock your full day</Text>
      </Touchable>
      <Text style={[Typography.caption, { color: Colors.textMuted, marginTop: 10 }]}>
        One-time purchase. Morning stays free.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: Spacing.lg,
  },
  cta: {
    marginTop: 24,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: Radius.pill,
    backgroundColor: Colors.accent,
  },
});
