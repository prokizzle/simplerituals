import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { Spacing } from '../design-tokens/spacing';
import { Ritual, TimeConfig } from '../data/rituals';
import { RitualCTARow } from './RitualCTARow';
import { FocusedRitual } from './FocusedRitual';

interface NextRitualHeroProps {
  time: TimeConfig;
  done: number;
  total: number;
  nextRitual: Ritual | undefined;
  onBegin: () => void;
  onSkip: () => void;
}

export function NextRitualHero({
  time,
  done,
  total,
  nextRitual,
  onBegin,
  onSkip,
}: NextRitualHeroProps) {
  const accent = Colors.accent;

  return (
    <View testID="next-ritual-hero" style={styles.container}>
      {/* Eyebrow row */}
      <View style={styles.eyebrowRow}>
        <Text style={[Typography.captionBold, { color: Colors.textMuted, letterSpacing: 2.4 }]}>
          {time.label.toUpperCase()}
        </Text>
        <View style={styles.countBadge}>
          <Text style={[Typography.title2, { color: accent }]}>{done}</Text>
          <Text style={[Typography.captionBold, { color: Colors.textMuted, letterSpacing: 2, marginLeft: 6 }]}>
            OF {total}
          </Text>
        </View>
      </View>

      {/* Content: next ritual or all-done */}
      {nextRitual ? (
        <View>
          <FocusedRitual ritual={nextRitual} label="NEXT RITUAL" />

          {/* CTA row */}
          <RitualCTARow onBegin={onBegin} onSkip={onSkip} />
        </View>
      ) : (
        // All-done state
        <View>
          <Text style={[Typography.captionBold, { color: accent, letterSpacing: 1.8, marginBottom: 10 }]}>
            YOU'RE THROUGH
          </Text>
          <Text style={[Typography.title3Serif, { color: Colors.textPrimary }]}>
            All your {time.label.toLowerCase()} musts<Text style={{ color: accent }}>.</Text> Done.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: Spacing.lg,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  countBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
});
