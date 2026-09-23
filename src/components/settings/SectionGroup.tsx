import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../../design-tokens/colors';
import { Typography } from '../../design-tokens/typography';

interface SectionGroupProps {
  header: string;
  children: React.ReactNode;
}

export function SectionGroup({ header, children }: SectionGroupProps) {
  return (
    <View style={styles.sectionGroup}>
      <Text style={[Typography.sectionEyebrow, { color: 'rgba(30,30,30,0.45)', paddingLeft: 4, marginBottom: 10 }]}>{header.toUpperCase()}</Text>
      <View style={styles.groupCard}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionGroup: { paddingHorizontal: 22, marginBottom: 22 },
  groupCard: { backgroundColor: '#fff', borderRadius: 20, borderWidth: 0.5, borderColor: Colors.hairline, paddingHorizontal: 18, shadowColor: 'rgba(30,30,30,0.03)', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 1, shadowRadius: 6 },
});
