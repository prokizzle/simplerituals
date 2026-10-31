import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Touchable } from './Touchable';
import { Feather } from '@expo/vector-icons';
import { Colors } from '../design-tokens/colors';
import { HitTarget } from '../design-tokens/spacing';
import { Typography } from '../design-tokens/typography';

interface UpdateBannerProps {
  onReload: () => void;
  onDismiss: () => void;
}

/**
 * A thin, dismissible offer to apply a downloaded update.
 *
 * Deliberately not a modal. Someone opens this app for fifteen seconds to tick
 * one thing off, and a dialog demanding a decision about app updates is the kind
 * of friction the product removed streaks to avoid. A strip they can ignore
 * costs nothing; the update applies on the next cold start regardless.
 */
export function UpdateBanner({ onReload, onDismiss }: UpdateBannerProps) {
  // It is the topmost thing on screen, so it is the one that clears the status bar.
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: VERTICAL_PADDING + insets.top }]} accessibilityRole="alert">
      <Text style={styles.label} numberOfLines={1}>An update is ready</Text>
      <Touchable
        onPress={onReload}
        style={styles.cta}
        accessibilityRole="button"
        accessibilityLabel="Reload now to apply the update"
      accessibilityState={{}}>
        <Text style={styles.ctaText}>Reload now</Text>
      </Touchable>
      <Touchable
        onPress={onDismiss}
        style={styles.dismiss}
        accessibilityRole="button"
        accessibilityLabel="Dismiss update notice"
      accessibilityState={{}}>
        <Feather name="x" size={15} color={Colors.textTertiary} />
      </Touchable>
    </View>
  );
}

const VERTICAL_PADDING = 8;

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: VERTICAL_PADDING,
    backgroundColor: Colors.accentSoft,
  },
  label: { ...Typography.caption, color: Colors.accentText, flex: 1 },
  cta: { minHeight: HitTarget.min, paddingHorizontal: 10, justifyContent: 'center' },
  ctaText: { ...Typography.captionBold, color: Colors.accentText },
  dismiss: {
    width: HitTarget.min,
    height: HitTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
