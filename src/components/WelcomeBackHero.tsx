import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { Spacing } from '../design-tokens/spacing';
import { Ritual, TimeConfig } from '../data/rituals';
import { FocusedRitual } from './FocusedRitual';
import { RitualCTARow } from './RitualCTARow';

interface WelcomeBackHeroProps {
  time: TimeConfig;
  ritual: Ritual;
  onBegin: () => void;
}

/**
 * The Today hero after a gap (SIM-188). The greeting leads and one ritual follows. There
 * is no tally, no postpone and no "then": the only ask is to start with one. The copy never
 * says how long the person was away.
 */
export function WelcomeBackHero({ time, ritual, onBegin }: WelcomeBackHeroProps) {
  return (
    <View style={styles.container}>
      <Text style={[Typography.captionBold, styles.window]}>{time.label.toUpperCase()}</Text>

      <Text accessibilityRole="header" style={styles.greeting}>
        Welcome back<Text style={{ color: Colors.terracotta }}>.</Text>
        {'\n'}
        <Text style={{ color: Colors.textSecondary }}>Start with one.</Text>
      </Text>

      <FocusedRitual ritual={ritual} nameStyle={Typography.title} />

      <RitualCTARow onBegin={onBegin} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: Spacing.lg,
  },
  window: {
    color: Colors.textMuted,
    letterSpacing: 2.4,
    marginBottom: 18,
  },
  greeting: {
    ...Typography.display,
    marginBottom: 28,
  },
});
