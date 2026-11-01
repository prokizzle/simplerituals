import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { Radius } from '../design-tokens/spacing';

interface EmptyRitualsStateProps {
  segmentLabel: string;
  onAdd: () => void;
}

export function EmptyRitualsState({ segmentLabel, onAdd }: EmptyRitualsStateProps) {
  return (
    <View style={styles.wrap}>
      <Text style={[Typography.title2, styles.title]}>Nothing here yet</Text>
      <Text style={[Typography.subheadline, styles.body]}>
        No rituals for your {segmentLabel.toLowerCase()}. Add one to begin.
      </Text>
      <Touchable
        style={styles.cta}
        onPress={onAdd}
        accessibilityRole="button"
        accessibilityLabel="Add your first ritual"
      accessibilityState={{}}>
        <Text style={styles.ctaText}>Add your first ritual</Text>
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24 },
  title: { color: Colors.charcoal, marginBottom: 6 },
  body: { color: Colors.textMuted, textAlign: 'center', marginBottom: 20 },
  cta: {
    paddingHorizontal: 22,
    minHeight: 48,
    paddingVertical: 12,
    borderRadius: Radius.pill,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontFamily: Typography.bodyMedium.fontFamily,
    fontSize: 15,
    fontWeight: '700',
    color: '#fff',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
});
