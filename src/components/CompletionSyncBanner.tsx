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
import { HitTarget, Radius } from '../design-tokens/spacing';

/** Distance from the bottom inset to the banner's lower edge. */
const BOTTOM_GAP = 28;

/**
 * How much of the Today list, above the bottom inset, the banner covers: its
 * gap, its own height (the 48dp Retry target, which is taller than the caption)
 * and a little air. The list pads by this while the banner shows so its last
 * row stays readable.
 */
export const SYNC_BANNER_CLEARANCE = BOTTOM_GAP + HitTarget.android + 12;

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
        style={styles.retryBtn}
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
    // Vertical padding is the Retry target's job: the banner is as tall as it, 48 instead of 44.
    paddingHorizontal: 14,
    backgroundColor: Colors.textPrimary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  copy: { ...Typography.caption, color: Colors.white, flexShrink: 1 },
  // Retry was a bare 16pt caption. The box is 48 both ways; the negative margin keeps the label's
  // right edge where the banner's padding put it.
  retryBtn: {
    minHeight: HitTarget.android,
    minWidth: HitTarget.android,
    paddingHorizontal: 12,
    marginRight: -12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retry: { ...Typography.captionBold, color: Colors.white },
});
