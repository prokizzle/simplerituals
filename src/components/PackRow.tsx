import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from './Touchable';
import { isProPack } from '../config/windowAccess';
import { Typography } from '../design-tokens/typography';
import { Colors } from '../design-tokens/colors';
import { TIMES } from '../data/rituals';
import type { Pack } from '../data/packs';
import { Radius } from '../design-tokens/spacing';

interface PackRowProps {
  pack: Pack;
  onPreview: () => void;
  accent: string;
}

export function PackRow({ pack, onPreview, accent }: PackRowProps) {
  const SKY = TIMES[pack.tone];
  return (
    <Touchable
      onPress={onPreview}
      style={styles.packRow}
      accessibilityRole="button"
      accessibilityLabel={`Preview ${pack.name}, ${pack.count} rituals by ${pack.by}`}
      accessibilityState={{}}
    >
      <View style={[styles.packThumb, { backgroundColor: `${SKY.skyTop}66` }]}>
        <View style={[styles.packThumbSky, { backgroundColor: SKY.skyMid }]} />
        <View style={[styles.packThumbSun, { backgroundColor: SKY.sun }]} />
      </View>
      <View style={styles.packRowBody}>
        <Text style={[Typography.largeTitle, { fontSize: 17, color: '#1a1a1a' }]}>{pack.name}</Text>
        <Text style={[Typography.caption, { color: Colors.textMuted, marginTop: 2, fontStyle: 'italic' }]}>{pack.sub}</Text>
        <Text style={[Typography.caption, { color: Colors.textMuted, marginTop: 4 }]}>
          {pack.count} rituals · {pack.by}
        </Text>
      </View>
      {isProPack(pack) && (
        <View style={styles.rowPlusBadge}>
          <Text style={styles.rowPlusText}>Plus</Text>
        </View>
      )}
      <View style={[styles.rowPreview, { backgroundColor: accent + '10', borderColor: accent + '26' }]}>
        <Text style={[styles.rowPreviewText, { color: accent }]}>Preview</Text>
        <Text style={[styles.rowPreviewChevron, { color: accent }]}>›</Text>
      </View>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  packRow: {
    marginHorizontal: 18, marginBottom: 10, padding: 14, borderRadius: Radius.md,
    backgroundColor: '#fff', borderWidth: 0.5, borderColor: Colors.hairline,
    flexDirection: 'row', alignItems: 'center', gap: 14,
  },
  packThumb: { width: 72, height: 72, borderRadius: Radius.md, position: 'relative', overflow: 'hidden' },
  packThumbSky: { position: 'absolute', top: 0, left: 0, right: 0, bottom: '35%' },
  packThumbSun: { position: 'absolute', top: '30%', left: '30%', width: 20, height: 20, borderRadius: Radius.pill, opacity: 0.6 },
  packRowBody: { flex: 1, minWidth: 0 },
  rowPlusBadge: { marginRight: 8, paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs, backgroundColor: Colors.accent + '22' },
  rowPlusText: { fontFamily: 'DM Sans', fontSize: 8, fontWeight: '700', letterSpacing: 1.5, textTransform: 'uppercase', color: Colors.accent },
  rowPreview: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill,
    borderWidth: 0.5,
  },
  rowPreviewText: { fontFamily: 'DM Sans', fontSize: 10.5, fontWeight: '700' },
  rowPreviewChevron: { fontSize: 13 },
});
