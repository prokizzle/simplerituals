import React from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet
} from 'react-native';
import { Touchable } from '../Touchable';
import { Colors } from '../../design-tokens/colors';
import { Typography } from '../../design-tokens/typography';
import { hasAnySignInProvider } from '../../auth/signInProviders';
import type { ScreenProps } from './types';
import { HitTarget, Radius } from '../../design-tokens/spacing';

export function WelcomeScreen({ onNext, onSignIn, heroRef }: ScreenProps) {
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <View style={styles.sunArc}>
        <View style={[styles.sunHalo, { backgroundColor: '#e8a55c' }]} />
        <View style={[styles.sunOuter, { backgroundColor: '#e8a55c' }]} />
        <View style={[styles.sunInner, { backgroundColor: '#e8a55c' }]} />
      </View>
      <View style={{ flex: 1 }} />
      <Text ref={heroRef} accessibilityRole="header" style={[styles.heroText, { textAlign: 'center' }]}>
        One small ritual<Text style={{ color: Colors.accent }}>.</Text>{'\n'}Made yours.
      </Text>
      <Text style={[Typography.subheadline, { textAlign: 'center', marginTop: 14, maxWidth: 300, alignSelf: 'center', color: Colors.textSecondary }]}>
        Create one ritual in your own words in about a minute.
      </Text>
      <View style={{ flex: 1 }} />
      {/* No provider (anonymous-only Android) means no account to sign in to. */}
      {hasAnySignInProvider && (
        <Touchable
          onPress={onSignIn ?? onNext}
          style={styles.signInBtn}
          accessibilityRole="button"
          accessibilityLabel="Sign in to an existing account"
          accessibilityState={{}}>
          <Text style={styles.signInText}>Already have an account? <Text style={{ color: Colors.accent, fontWeight: '700' }}>Sign in</Text></Text>
        </Touchable>
      )}
      <View style={{ flex: 1 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 32, paddingBottom: 24 },
  heroText: { fontFamily: Typography.largeTitle.fontFamily, fontSize: 38, lineHeight: 42, color: '#1A1A1A', letterSpacing: -0.4 },
  sunArc: { alignItems: 'center', justifyContent: 'center', height: 130, position: 'relative' },
  sunHalo: { position: 'absolute', width: 120, height: 60, top: 30, borderRadius: Radius.pill, opacity: 0.12 },
  sunOuter: { position: 'absolute', width: 36, height: 36, borderRadius: Radius.pill, top: 42, opacity: 0.4 },
  sunInner: { position: 'absolute', width: 18, height: 18, borderRadius: Radius.pill, top: 51, opacity: 0.85 },
  // One line of 13pt caption. The box is 48 tall so the link is a target, not just text; the
  // margin it had is inside the box now.
  signInBtn: {
    alignSelf: 'center',
    minHeight: HitTarget.android,
    minWidth: HitTarget.android,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  signInText: { fontFamily: Typography.caption.fontFamily, fontSize: 13, color: Colors.textMuted },
});
