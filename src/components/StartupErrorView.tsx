import React from 'react';
import {
  StyleSheet,
  Text,
  View
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { Radius } from '../design-tokens/spacing';

export function StartupErrorView({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.root} accessibilityLiveRegion="polite">
      <Text style={Typography.title}>Couldn’t load your rituals</Text>
      <Text style={styles.copy}>
        Check your connection and try again. Your saved rituals are still safe.
      </Text>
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
