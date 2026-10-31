import React from 'react';
import {
  StyleSheet,
  Text,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Touchable } from './Touchable';
import { useRitualStore } from '../store/ritualStore';
import { useAnnounceWhenShown } from '../hooks/useAnnounceWhenShown';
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

const COPY = 'Couldn’t save that check-in.';

export function CompletionSyncBanner() {
  const failedWindow = useRitualStore((state) => state.completionSyncError);
  const retryCompletions = useRitualStore((state) => state.retryCompletions);
  const insets = useSafeAreaInsets();
  const retryLabel = failedWindow ? `Retry saving your ${failedWindow} check-in` : null;
  // Spoken explicitly rather than through a live region, which is Android-only (goodparts-a7s).
  useAnnounceWhenShown(retryLabel && `${COPY} ${retryLabel}.`);
  if (!retryLabel) return null;
  return (
    <View style={[styles.banner, { bottom: insets.bottom + BOTTOM_GAP }]}>
      <Text style={styles.copy}>{COPY}</Text>
      <Touchable
        onPress={() => { void retryCompletions(); }}
        accessibilityRole="button"
        accessibilityLabel={retryLabel}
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
