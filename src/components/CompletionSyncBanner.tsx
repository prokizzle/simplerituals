import React from 'react';
import {
  StyleSheet,
  Text,
  View
} from 'react-native';
import { Touchable } from './Touchable';
import { useRitualStore } from '../store/ritualStore';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { Radius } from '../design-tokens/spacing';

export function CompletionSyncBanner() {
  const failedWindow = useRitualStore((state) => state.completionSyncError);
  const retryCompletions = useRitualStore((state) => state.retryCompletions);
  if (!failedWindow) return null;
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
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
    bottom: 28,
    borderRadius: Radius.sm,
    padding: 14,
    backgroundColor: Colors.textPrimary,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  copy: { ...Typography.caption, color: Colors.white },
  retry: { ...Typography.captionBold, color: Colors.white },
});
