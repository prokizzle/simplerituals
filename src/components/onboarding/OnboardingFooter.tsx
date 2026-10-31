import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Touchable } from '../Touchable';
import { Colors } from '../../design-tokens/colors';
import { Typography } from '../../design-tokens/typography';
import { Radius } from '../../design-tokens/spacing';
import { Elevation, Glow } from '../../design-tokens/elevation';

interface OnboardingFooterProps {
  step: number;
  totalSteps: number;
  packName: string;
  hasCustomRitual: boolean;
  canContinue: boolean;
  /** A completion write is in flight; both terminal actions must stay inert. */
  busy: boolean;
  onNext: () => void;
  onRequestNotifications: () => void;
  onComplete: () => void;
  /** Reports the footer's height, which grows with accessibility text sizes. */
  onLayout?: (event: LayoutChangeEvent) => void;
}

function primaryLabel(
  step: number,
  packName: string,
  hasCustomRitual: boolean,
  canContinue: boolean,
): string {
  if (step === 0) return 'Begin with one ritual';
  if (!canContinue) return 'Choose one above';
  if (step === 1) return hasCustomRitual ? 'Continue with my ritual' : `Use ${packName}`;
  if (step === 2) return 'This feels right';
  return 'Allow gentle nudges';
}

export function OnboardingFooter({
  step,
  totalSteps,
  packName,
  hasCustomRitual,
  canContinue,
  busy,
  onNext,
  onRequestNotifications,
  onComplete,
  onLayout,
}: OnboardingFooterProps) {
  const handlePrimary = step === totalSteps - 1
    ? onRequestNotifications
    : onNext;
  // The dots sit under Android's 3-button bar and the home indicator otherwise.
  const insets = useSafeAreaInsets();
  const paddingBottom = Math.max(MIN_BOTTOM_PADDING, insets.bottom + 8);

  return (
    <View style={[styles.footer, { paddingBottom }]} onLayout={onLayout}>
      <Touchable
        style={[styles.cta, (!canContinue || busy) && styles.ctaDisabled]}
        onPress={handlePrimary}
        disabled={!canContinue || busy}
        accessibilityRole="button"
        accessibilityLabel={primaryLabel(step, packName, hasCustomRitual, canContinue)}
        accessibilityState={{ disabled: !canContinue || busy, busy }}
        aria-busy={busy}
      >
        <Text style={styles.ctaText}>{primaryLabel(step, packName, hasCustomRitual, canContinue)}</Text>
      </Touchable>
      {step === totalSteps - 1 && (
        <Touchable
          onPress={onComplete}
          style={styles.secondaryButton}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Skip reminders and open Today"
          accessibilityState={{ disabled: busy, busy }}
          aria-busy={busy}
        >
          <Text style={styles.secondaryText}>Not now — open Today</Text>
        </Touchable>
      )}
      {/* `accessible` folds the dots into one element, so the label is reachable and read once. */}
      <View
        style={styles.dots}
        accessible
        accessibilityRole="text"
        accessibilityLabel={`Step ${step + 1} of ${totalSteps}`}
      >
        {Array.from({ length: totalSteps }).map((_, index) => (
          <View
            key={index}
            style={[styles.dot, index === step && styles.dotActive, { width: index === step ? 18 : 6 }]}
          />
        ))}
      </View>
    </View>
  );
}

const MIN_BOTTOM_PADDING = 14;

const styles = StyleSheet.create({
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 28, paddingTop: 14, backgroundColor: 'rgba(239,234,226,0.96)' },
  cta: { ...Glow.cta, width: '100%', minHeight: 54, paddingVertical: 14, paddingHorizontal: 20, borderRadius: Radius.pill, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaDisabled: { ...Elevation.none, opacity: 0.45 },
  ctaText: { fontFamily: Typography.bodyMedium.fontFamily, fontSize: 15, fontWeight: '700', color: '#fff', letterSpacing: 0.5, textAlign: 'center' },
  secondaryButton: { alignSelf: 'center', minHeight: 44, marginTop: 6, paddingHorizontal: 12, justifyContent: 'center' },
  secondaryText: { fontFamily: Typography.caption.fontFamily, fontSize: 13, color: Colors.textTertiary, fontWeight: '600' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 14 },
  dot: { height: 6, borderRadius: Radius.pill, backgroundColor: 'rgba(30,30,30,0.18)' },
  dotActive: { backgroundColor: Colors.accent },
});
