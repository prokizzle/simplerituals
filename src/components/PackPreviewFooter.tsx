import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Touchable } from './Touchable';
import { Radius } from '../design-tokens/spacing';
import { CHROME_MAX_FONT_SCALE } from '../design-tokens/typography';

interface PackPreviewFooterProps {
  accent: string;
  isCurrent: boolean;
  packName: string;
  onSwitch: () => void;
}

export function PackPreviewFooter({
  accent,
  isCurrent,
  packName,
  onSwitch,
}: PackPreviewFooterProps) {
  return (
    <View style={styles.footer}>
      {isCurrent ? (
        <View style={[styles.currentCta, { backgroundColor: accent + '12', borderColor: accent + '33' }]}>
          <Text style={[styles.currentCtaText, { color: accent }]} accessibilityLabel="This is your current set">
            <Text aria-hidden>✓ </Text>This is your current set
          </Text>
        </View>
      ) : (
        <>
          <Touchable
            style={[styles.switchCta, { backgroundColor: accent }]}
            onPress={onSwitch}
            accessibilityRole="button"
            accessibilityLabel={`Switch to ${packName}`}
            accessibilityState={{}}
          >
            <Text style={styles.switchCtaText}>Switch to this set</Text>
            <Text maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={styles.switchCtaChevron}>›</Text>
          </Touchable>
          <Text style={styles.switchNote}>
            Replaces your current set · kept so you can switch back
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(30,30,30,0.07)',
    backgroundColor: '#faf7f2',
  },
  currentCta: {
    minHeight: 52,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentCtaText: {
    fontFamily: 'DM Sans',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  switchCta: {
    minHeight: 52,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  switchCtaText: {
    fontFamily: 'DM Sans',
    fontSize: 14.5,
    fontWeight: '700',
    color: Colors.white,
    letterSpacing: 0.3,
    flexShrink: 1,
    textAlign: 'center',
  },
  switchCtaChevron: { fontSize: 18, color: Colors.white },
  switchNote: {
    fontSize: 11.5,
    color: Colors.textMuted,
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 10,
  },
});
