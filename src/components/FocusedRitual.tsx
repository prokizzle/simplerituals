import React from 'react';
import { View, Text, StyleSheet, type TextStyle } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { CHROME_MAX_FONT_SCALE, Typography } from '../design-tokens/typography';
import { Ritual, TIERS } from '../data/rituals';

interface FocusedRitualProps {
  ritual: Ritual;
  /** Caption before the tier rule, e.g. "NEXT RITUAL". Omitted, the rule starts the row. */
  label?: string;
  /** Type step for the ritual's name; the hero it sits in decides how loud it is. */
  nameStyle?: TextStyle;
}

/** The ritual a hero points at: tier rule, name and when it's scheduled. */
export function FocusedRitual({ ritual, label, nameStyle = Typography.largeTitle }: FocusedRitualProps) {
  const accent = Colors.accent;
  const tier = TIERS[ritual.tier];

  return (
    <View>
      <View style={styles.labelRow}>
        {label ? (
          <Text style={[Typography.captionBold, { color: accent, letterSpacing: 1.8 }]}>{label}</Text>
        ) : null}
        <View style={styles.labelDivider} />
        <View style={styles.tierBadge}>
          <Text style={[styles.tierBadgeMark, { color: accent }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>{tier.mark}</Text>
          <Text style={[Typography.captionBold, { color: Colors.textMuted, letterSpacing: 1.8 }]}>
            {tier.label.toUpperCase()}
          </Text>
        </View>
      </View>

      <Text style={nameStyle}>
        {ritual.n}
        <Text style={{ color: Colors.terracotta }}>.</Text>
      </Text>

      <Text style={[Typography.subheadline, { marginTop: 10, color: Colors.textSecondary }]}>
        {ritual.sub ? `${ritual.sub} · ` : ''}
        scheduled for{' '}
        <Text style={{ fontStyle: 'normal', fontWeight: '600', color: Colors.textTertiary }}>
          {ritual.t || 'anytime'}
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // Wraps at accessibility text sizes so the tier badge drops to a second line instead of
  // running off the screen (goodparts-2tz).
  labelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 6,
    marginBottom: 10,
  },
  labelDivider: {
    flexGrow: 1,
    minWidth: 12,
    height: 1,
    backgroundColor: Colors.accent + '22',
  },
  tierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tierBadgeMark: {
    fontSize: 14,
    fontFamily: Typography.title3Serif.fontFamily,
    lineHeight: 18,
  },
});
