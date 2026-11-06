import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';

interface FeatureRowProps {
  icon: string;
  text: string;
}

export function FeatureRow({ icon, text }: FeatureRowProps) {
  return (
    <View style={styles.featureRow}>
      <Text style={styles.featureIcon} aria-hidden>{icon}</Text>
      <Text style={[Typography.bodyMedium, { color: '#1A1A1A' }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featureIcon: { fontSize: 14, color: Colors.accent, fontFamily: Typography.title3Serif.fontFamily, width: 20, textAlign: 'center' },
});
