import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { Spacing } from '../design-tokens/spacing';
import { Ritual, TimeConfig, TIERS } from '../data/rituals';
import { ProgressDots } from './ProgressDots';
import { RitualCTARow } from './RitualCTARow';
import { ThenRow } from './ThenRow';

interface NextRitualHeroProps {
  time: TimeConfig;
  done: number;
  total: number;
  nextRitual: Ritual | undefined;
  afterNext: Ritual | undefined;
  onBegin: () => void;
  onSkip: () => void;
}

export function NextRitualHero({
  time,
  done,
  total,
  nextRitual,
  afterNext,
  onBegin,
  onSkip,
}: NextRitualHeroProps) {
  const accent = Colors.accent;

  return (
    <View style={styles.container}>
      {/* Eyebrow row */}
      <View style={styles.eyebrowRow}>
        <Text style={[Typography.captionBold, { color: 'rgba(30,30,30,0.5)', letterSpacing: 2.4 }]}>
          {time.label.toUpperCase()}
        </Text>
        <View style={styles.countBadge}>
          <Text style={[Typography.title2, { color: accent }]}>{done}</Text>
          <Text style={[Typography.captionBold, { color: 'rgba(30,30,30,0.45)', letterSpacing: 2, marginLeft: 6 }]}>
            OF {total}
          </Text>
        </View>
      </View>

      {/* Progress dots */}
      <ProgressDots total={total} done={done} />

      {/* Content: next ritual or all-done */}
      {nextRitual ? (
        <View>
          <View style={styles.nextLabelRow}>
            <Text style={[Typography.captionBold, { color: accent, letterSpacing: 1.8 }]}>
              NEXT RITUAL
            </Text>
            <View style={styles.labelDivider} />
            <View style={styles.tierBadge}>
              <Text style={[styles.tierBadgeMark, { color: accent }]}>
                {TIERS[nextRitual.tier].mark}
              </Text>
              <Text style={[Typography.captionBold, { color: 'rgba(30,30,30,0.5)', letterSpacing: 1.8 }]}>
                {TIERS[nextRitual.tier].label.toUpperCase()}
              </Text>
            </View>
          </View>

          <Text style={Typography.largeTitle}>
            {nextRitual.n}
            <Text style={{ color: Colors.terracotta }}>.</Text>
          </Text>

          <Text style={[Typography.subheadline, { marginTop: 10, color: 'rgba(30,30,30,0.6)' }]}>
            {nextRitual.sub ? `${nextRitual.sub} · ` : ''}
            scheduled for{' '}
            <Text style={{ fontStyle: 'normal', fontWeight: '600', color: 'rgba(30,30,30,0.75)' }}>
              {nextRitual.t || 'anytime'}
            </Text>
          </Text>

          {/* CTA row */}
          <RitualCTARow onBegin={onBegin} onSkip={onSkip} />

          {/* After this */}
          {afterNext && <ThenRow ritual={afterNext} />}
        </View>
      ) : (
        // All-done state
        <View>
          <Text style={[Typography.captionBold, { color: accent, letterSpacing: 1.8, marginBottom: 10 }]}>
            YOU'RE THROUGH
          </Text>
          <Text style={Typography.largeTitle}>
            All your {time.label.toLowerCase()} musts<Text style={{ color: accent }}>.</Text> Done.
          </Text>
          <Text style={[Typography.subheadline, { marginTop: 10, color: 'rgba(30,30,30,0.6)' }]}>
            {time.copy}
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
  nextLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  labelDivider: {
    flex: 1,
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
