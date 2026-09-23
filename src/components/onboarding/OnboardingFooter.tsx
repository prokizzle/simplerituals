import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Colors } from '../../design-tokens/colors';
import { Typography } from '../../design-tokens/typography';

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
}: OnboardingFooterProps) {
  const handlePrimary = step === totalSteps - 1
    ? onRequestNotifications
    : onNext;

  return (
    <View style={styles.footer}>
      <TouchableOpacity
        style={[styles.cta, (!canContinue || busy) && styles.ctaDisabled]}
        onPress={handlePrimary}
        disabled={!canContinue || busy}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={primaryLabel(step, packName, hasCustomRitual, canContinue)}
        accessibilityState={{ disabled: !canContinue || busy, busy }}
        aria-busy={busy}
      >
        <Text style={styles.ctaText}>{primaryLabel(step, packName, hasCustomRitual, canContinue)}</Text>
      </TouchableOpacity>
      {step === totalSteps - 1 && (
        <TouchableOpacity
          onPress={onComplete}
          style={styles.secondaryButton}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Skip reminders and open Today"
          accessibilityState={{ disabled: busy, busy }}
          aria-busy={busy}
        >
          <Text style={styles.secondaryText}>Not now — open Today</Text>
        </TouchableOpacity>
      )}
      <View style={styles.dots} accessibilityLabel={`Step ${step + 1} of ${totalSteps}`}>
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

const styles = StyleSheet.create({
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 28, paddingBottom: 38, paddingTop: 14, backgroundColor: 'rgba(239,234,226,0.96)' },
  cta: { width: '100%', height: 54, borderRadius: 999, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center', shadowColor: Colors.accent, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.2, shadowRadius: 16 },
  ctaDisabled: { opacity: 0.45, shadowOpacity: 0 },
  ctaText: { fontFamily: Typography.bodyMedium.fontFamily, fontSize: 15, fontWeight: '700', color: '#fff', letterSpacing: 0.5 },
  secondaryButton: { alignSelf: 'center', minHeight: 44, marginTop: 6, paddingHorizontal: 12, justifyContent: 'center' },
  secondaryText: { fontFamily: Typography.caption.fontFamily, fontSize: 13, color: 'rgba(30,30,30,0.7)', fontWeight: '600' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 14 },
  dot: { height: 6, borderRadius: 3, backgroundColor: 'rgba(30,30,30,0.18)' },
  dotActive: { backgroundColor: Colors.accent },
});
