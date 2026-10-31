import React from 'react';
import {
  View,
  Text,
  StyleSheet
} from 'react-native';
import { Touchable } from '../Touchable';
import { Colors } from '../../design-tokens/colors';
import { HitTarget } from '../../design-tokens/spacing';
import { CHROME_MAX_FONT_SCALE, Typography } from '../../design-tokens/typography';

interface SettingsHeaderProps {
  onBack?: () => void;
}

/**
 * Settings title block. Renders a back affordance only when onBack is provided —
 * i.e. single-page mode, where the tab bar is hidden and Settings is reached
 * from the Today header. In tab mode onBack is omitted and the tab bar handles
 * navigation, so no back button shows.
 */
export function SettingsHeader({ onBack }: SettingsHeaderProps) {
  return (
    <View style={styles.header}>
      {onBack && (
        <Touchable
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back to today"
        accessibilityState={{}}>
          <Text style={styles.backIcon} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>‹</Text>
        </Touchable>
      )}
      <Text style={[Typography.sectionEyebrow, { color: Colors.textMuted }]}>You</Text>
      <Text style={Typography.largeTitle}>
        Quiet settings<Text style={{ color: Colors.accent }}>.</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 24, paddingBottom: 14 },
  backBtn: {
    width: HitTarget.min,
    height: HitTarget.min,
    borderRadius: HitTarget.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8,
    marginBottom: 6,
    backgroundColor: 'rgba(255,255,255,0.5)',
    borderWidth: 0.5,
    borderColor: Colors.hairline,
  },
  backIcon: { fontSize: 26, color: Colors.textTertiary, lineHeight: 28 },
});
