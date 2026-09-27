import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from '../Touchable';
import { Typography } from '../../design-tokens/typography';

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
    marginHorizontal: 18, marginBottom: 18, padding: 20, borderRadius: 22,
    backgroundColor: '#1f3320', overflow: 'hidden',
    shadowColor: 'rgba(30,30,30,0.18)', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 1, shadowRadius: 16,
  },
  premiumBtn: { marginTop: 16, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, backgroundColor: '#fff', alignSelf: 'flex-start' },
});
