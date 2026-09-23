import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Typography } from '../design-tokens/typography';
import type { Ritual } from '../data/rituals';

interface ThenRowProps {
  ritual: Ritual;
}

export function ThenRow({ ritual }: ThenRowProps) {
  return (
    <View style={styles.thenRow}>
      <Text style={[Typography.caption, { color: 'rgba(30,30,30,0.45)' }]}>Then</Text>
      <Text style={[{ fontFamily: Typography.subheadline.fontFamily, fontSize: 13, color: 'rgba(30,30,30,0.7)', flex: 1 }]}>
        {ritual.n}
      </Text>
      <Text style={[Typography.ritualRowTime, { color: 'rgba(30,30,30,0.4)' }]}>
        {ritual.t}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  thenRow: {
    marginTop: 18, paddingTop: 14,
    borderTopWidth: 1, borderTopColor: 'rgba(30,30,30,0.08)',
    flexDirection: 'row', alignItems: 'center', gap: 10, opacity: 0.75,
  },
});
