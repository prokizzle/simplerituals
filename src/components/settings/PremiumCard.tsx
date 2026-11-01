import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from '../Touchable';
import { Typography } from '../../design-tokens/typography';
import { Radius } from '../../design-tokens/spacing';
import { Elevation } from '../../design-tokens/elevation';

// The pill is 36pt tall (10pt padding around one 16pt caption line) and keeps that look. The slop
// takes it to 48, clearing 44pt and 48dp, inside the card's 20pt padding.
export const UNLOCK_HIT_SLOP = { top: 6, bottom: 6, left: 0, right: 0 } as const;

interface PremiumCardProps {
  onUnlock: () => void;
}

/** The dark "FULL DAY" upsell card in Settings; opens the paywall. */
export function PremiumCard({ onUnlock }: PremiumCardProps) {
  return (
    <View style={styles.premiumCard}>
      <Text style={[Typography.captionBold, { color: '#e8a55c', letterSpacing: 2, marginBottom: 8 }]}>✦ FULL DAY</Text>
      <Text style={[Typography.title, { color: '#fff', fontSize: 24 }]}>
        Unlock your full day<Text style={{ color: '#e8a55c' }}>.</Text>
      </Text>
      <Text style={[Typography.caption, { color: 'rgba(255,255,255,0.65)', marginTop: 8, fontStyle: 'italic' }]}>
        Morning is always free. Open the afternoon and evening windows with one purchase.
      </Text>
      <Touchable
        style={styles.premiumBtn}
        onPress={onUnlock}
        hitSlop={UNLOCK_HIT_SLOP}
        accessibilityRole="button"
        accessibilityLabel="Unlock your full day with a one-time purchase"
      accessibilityState={{}}>
        <Text style={[Typography.captionBold, { color: '#1f3320' }]}>Unlock once</Text>
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  premiumCard: {
    ...Elevation.floating,
    marginHorizontal: 18, marginBottom: 18, padding: 20, borderRadius: Radius.lg,
    backgroundColor: '#1f3320', overflow: 'hidden',
  },
  premiumBtn: { marginTop: 16, paddingHorizontal: 18, paddingVertical: 10, borderRadius: Radius.pill, backgroundColor: '#fff', alignSelf: 'flex-start' },
});
