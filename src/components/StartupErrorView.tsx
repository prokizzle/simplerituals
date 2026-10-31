import React from 'react';
import {
  StyleSheet,
  Text,
  View
} from 'react-native';
import { Touchable } from './Touchable';
import { useAnnounceWhenShown } from '../hooks/useAnnounceWhenShown';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { Radius } from '../design-tokens/spacing';

const TITLE = 'Couldn’t load your rituals';
const COPY = 'Check your connection and try again. Your saved rituals are still safe.';

export function StartupErrorView({ onRetry }: { onRetry: () => void }) {
  // Spoken explicitly rather than through a live region, which is Android-only (goodparts-a7s).
  useAnnounceWhenShown(`${TITLE}. ${COPY}`);
  return (
    <View style={styles.root}>
      <Text style={Typography.title} accessibilityRole="header">{TITLE}</Text>
      <Text style={styles.copy}>{COPY}</Text>
      <Touchable
        style={styles.button}
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel="Retry loading your rituals"
      accessibilityState={{}}>
        <Text style={styles.buttonText}>Try again</Text>
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  copy: { ...Typography.body, color: Colors.textSecondary, textAlign: 'center', marginTop: 10 },
  button: { marginTop: 24, backgroundColor: Colors.accent, paddingHorizontal: 22, paddingVertical: 12, borderRadius: Radius.pill },
  buttonText: { ...Typography.bodyMedium, color: Colors.white, fontWeight: '700' },
});
