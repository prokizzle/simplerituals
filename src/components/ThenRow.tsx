import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import type { Ritual } from '../data/rituals';

interface ThenRowProps {
  ritual: Ritual;
}

export function ThenRow({ ritual }: ThenRowProps) {
  return (
    <View style={styles.thenRow}>
      <Text style={[Typography.caption, { color: Colors.textMuted }]}>Then</Text>
      <Text style={[{ fontFamily: Typography.subheadline.fontFamily, fontSize: 13, color: Colors.textTertiary, flex: 1 }]}>
        {ritual.n}
      </Text>
      <Text style={[Typography.ritualRowTime, { color: Colors.textMuted }]}>
        {ritual.t}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  thenRow: {
    marginTop: 18, paddingTop: 14,
    borderTopWidth: 1, borderTopColor: 'rgba(30,30,30,0.08)',
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
});
