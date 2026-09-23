import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';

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
      <TouchableOpacity
        style={styles.cta}
        onPress={onAdd}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Add your first ritual"
      >
        <Text style={styles.ctaText}>Add your first ritual</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24 },
  title: { color: Colors.charcoal, marginBottom: 6 },
  body: { color: 'rgba(30,30,30,0.5)', textAlign: 'center', marginBottom: 20 },
  cta: {
    paddingHorizontal: 22,
    height: 48,
    borderRadius: 999,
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
  },
});
