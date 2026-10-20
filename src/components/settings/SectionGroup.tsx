import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../../design-tokens/colors';
import { Typography } from '../../design-tokens/typography';
import { Radius } from '../../design-tokens/spacing';
import { Elevation } from '../../design-tokens/elevation';

interface SectionGroupProps {
  header: string;
  children: React.ReactNode;
}

export function SectionGroup({ header, children }: SectionGroupProps) {
  return (
    <View style={styles.sectionGroup}>
      <Text style={[Typography.sectionEyebrow, { color: Colors.textMuted, paddingLeft: 4, marginBottom: 10 }]}>{header.toUpperCase()}</Text>
      <View style={styles.groupCard}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionGroup: { paddingHorizontal: 22, marginBottom: 22 },
  groupCard: { ...Elevation.card, backgroundColor: '#fff', borderRadius: Radius.lg, borderWidth: 0.5, borderColor: Colors.hairline, paddingHorizontal: 18 },
});
