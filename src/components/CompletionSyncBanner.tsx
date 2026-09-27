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

export function CompletionSyncBanner() {
  const failedWindow = useRitualStore((state) => state.completionSyncError);
  const syncCompletion = useRitualStore((state) => state.syncCompletion);
  if (!failedWindow) return null;
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
      <Text style={styles.copy}>Couldn’t save that check-in.</Text>
      <Touchable
        onPress={() => { void syncCompletion(failedWindow); }}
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
    borderRadius: 12,
    padding: 14,
    backgroundColor: Colors.textPrimary,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  copy: { ...Typography.caption, color: Colors.white },
  retry: { ...Typography.captionBold, color: Colors.white },
});
