import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import type { Pack } from '../data/packs';
import { Radius } from '../design-tokens/spacing';

interface CurrentSetCardProps {
  pack: Pack;
  onPreview: () => void;
  accent: string;
}

export function CurrentSetCard({ pack, onPreview, accent }: CurrentSetCardProps) {
  return (
    <Touchable
      onPress={onPreview}
      style={[styles.currentCard, { borderColor: accent }]}
      accessibilityRole="button"
      accessibilityLabel={`Preview ${pack.name}, your current set, ${pack.count} rituals by ${pack.by}`}
    accessibilityState={{}}>
      <View style={styles.currentBody}>
        <Text style={[Typography.largeTitle, { fontSize: 20, color: '#1a1a1a' }]}>{pack.name}</Text>
        <View style={[styles.currentBadge, { backgroundColor: accent + '14' }]}>
          <View style={[styles.currentBadgeDot, { backgroundColor: accent }]} />
          <Text style={[styles.currentBadgeText, { color: accent }]}>Current</Text>
        </View>
      </View>
      <Text style={[Typography.caption, { marginTop: 6, color: Colors.textMuted, fontStyle: 'italic' }]}>
        Active now · {pack.count} rituals · {pack.by}
      </Text>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  currentCard: {
    marginHorizontal: 18, marginBottom: 14, padding: 16, borderRadius: Radius.md,
    backgroundColor: '#fff', borderWidth: 1.5,
    position: 'relative', overflow: 'hidden',
  },
  currentBody: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  currentBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill },
  currentBadgeDot: { width: 5, height: 5, borderRadius: Radius.pill },
  currentBadgeText: { fontFamily: 'DM Sans', fontSize: 9, fontWeight: '700', letterSpacing: 1.5, textTransform: 'uppercase' },
});
