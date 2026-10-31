import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { CHROME_MAX_FONT_SCALE, Typography } from '../design-tokens/typography';
import { RitualRow } from './RitualRow';
import { Ritual, Tier, TIERS } from '../data/rituals';

interface TierSectionProps {
  tier: Tier;
  items: Ritual[];
  accent?: string;
  onToggle: (id: string) => void;
  onOpenDetail: (ritual: Ritual) => void;
  /** Hide the done-of-total tally, as welcome-back does for the whole screen (SIM-188). */
  showCount?: boolean;
}

export function TierSection({
  tier,
  items,
  accent = Colors.accent,
  onToggle,
  onOpenDetail,
  showCount = true,
}: TierSectionProps) {
  const cfg = TIERS[tier];
  const done = items.filter((r) => r.done).length;

  return (
    <View style={styles.section}>
      <View style={[styles.header, { borderBottomColor: accent + '22' }]}>
        <View style={styles.headerCopy}>
          <View style={styles.tierLabel}>
            <Text style={[styles.tierMark, { color: accent }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>{cfg.mark}</Text>
            <Text style={[Typography.captionBold, { color: accent, letterSpacing: 2.2 }]}>
              {cfg.label.toUpperCase()}
            </Text>
          </View>
          <Text style={[Typography.caption, { marginTop: 3, fontStyle: 'italic', color: Colors.textMuted }]}>
            {cfg.sub}
          </Text>
        </View>
        {showCount ? (
          <View style={styles.countRow}>
            <Text style={[Typography.title2, { color: accent }]}>{done}</Text>
            <Text style={Typography.denominator}>/{items.length}</Text>
          </View>
        ) : null}
      </View>
      {items.map((ritual, i) => (
        <RitualRow
          key={ritual.id}
          ritual={ritual}
          accent={accent}
          isLast={i === items.length - 1}
          onToggle={() => onToggle(ritual.id)}
          onOpenDetail={() => onOpenDetail(ritual)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 22,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingBottom: 10,
    borderBottomWidth: 1,
    marginBottom: 4,
  },
  // Shrinks so the tier's description wraps beside the count instead of running under it (goodparts-2tz).
  headerCopy: {
    flexShrink: 1,
    marginRight: 12,
  },
  tierLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tierMark: {
    fontFamily: Typography.title3Serif.fontFamily,
    fontSize: 18,
    lineHeight: 22,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 0,
  },
});
