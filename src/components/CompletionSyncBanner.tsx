import React from 'react';
import {
  StyleSheet,
  Text,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Touchable } from './Touchable';
import { useRitualStore } from '../store/ritualStore';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { Radius } from '../design-tokens/spacing';

/** Distance from the bottom inset to the banner's lower edge. */
const BOTTOM_GAP = 28;

/**
 * How much of the Today list, above the bottom inset, the banner covers: its
 * gap, its own height (padding plus one caption line) and a little air. The list
 * pads by this while the banner shows so its last row stays readable.
 */
export const SYNC_BANNER_CLEARANCE = BOTTOM_GAP + 48 + 12;

export function CompletionSyncBanner() {
  const failedWindow = useRitualStore((state) => state.completionSyncError);
  const retryCompletions = useRitualStore((state) => state.retryCompletions);
  const insets = useSafeAreaInsets();
  if (!failedWindow) return null;
  return (
    <View style={[styles.banner, { bottom: insets.bottom + BOTTOM_GAP }]} accessibilityLiveRegion="polite">
      <Text style={styles.copy}>Couldn’t save that check-in.</Text>
      <Touchable
        onPress={() => { void retryCompletions(); }}
        accessibilityRole="button"
        accessibilityLabel={`Retry saving your ${failedWindow} check-in`}
        accessibilityState={{}}
      >
        <Text style={styles.retry}>Retry</Text>
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 18,
    right: 18,
    borderRadius: Radius.sm,
    padding: 14,
    backgroundColor: Colors.textPrimary,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  copy: { ...Typography.caption, color: Colors.white },
  retry: { ...Typography.captionBold, color: Colors.white },
});
