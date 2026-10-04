import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Alert,
  Platform
} from 'react-native';
import { Touchable } from './Touchable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PurchasesPackage } from 'react-native-purchases';
import { useRevenueCat } from '../revenuecat/provider';
import { ENTITLEMENT_ID } from '../revenuecat/config';
import { PACKS } from '../data/packs';
import { Colors } from '../design-tokens/colors';
import { HitTarget, Spacing } from '../design-tokens/spacing';
import { Typography } from '../design-tokens/typography';
import { FeatureRow } from './FeatureRow';
import { PaywallProducts } from './PaywallProducts';
import { defaultLegalCopy } from './paywallLegal';
import { purchaseFailureAlert } from './purchaseFailure';
import { trackPaywallView, type PaywallTrigger } from '../revenuecat/purchaseFunnel';

interface PaywallViewProps {
  onDismiss: () => void;
  visible: boolean;
  trigger: PaywallTrigger;
  headline?: string;
  subcopy?: string;
  legal?: string;
  features?: string[];
}

const DEFAULT_LEGAL = defaultLegalCopy(Platform.OS);

const DEFAULT_FEATURES = [
  `Unlock all ${PACKS.filter((p) => !p.free).length} Pro packs`,
  'Every new pack, included',
  'Support independent development',
];

export function PaywallView({ onDismiss, visible, trigger, headline, subcopy, legal, features }: PaywallViewProps) {
  const { offerings, purchasePackage, restorePurchases, reloadOfferings, isReady } =
    useRevenueCat();
  const [purchasing, setPurchasing] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const insets = useSafeAreaInsets();
  const wasVisible = useRef(false);

  useEffect(() => {
    if (!visible) {
      wasVisible.current = false;
      return;
    }
    if (wasVisible.current) return;
    wasVisible.current = true;
    trackPaywallView(trigger);
  }, [trigger, visible]);

  const handlePurchase = async (pkg: PurchasesPackage) => {
    setPurchasing(true);
    try {
      await purchasePackage(pkg);
      onDismiss();
    } catch (e: unknown) {
      const alert = purchaseFailureAlert(e, Platform.OS);
      if (alert) Alert.alert(alert.title, alert.message);
    } finally {
      setPurchasing(false);
    }
  };

  const handleRestore = async () => {
    try {
      const info = await restorePurchases();
      if (info.entitlements.active[ENTITLEMENT_ID]) {
        onDismiss();
      } else {
        Alert.alert('No purchases found', 'No previous purchase was found to restore.');
      }
    } catch (e: any) {
      Alert.alert('Restore failed', e.message || 'Please try again.');
    }
  };

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await reloadOfferings();
    } finally {
      setRetrying(false);
    }
  };

  const products = offerings || [];

  return (
    <View style={styles.root}>
      <View style={[styles.safeTop, { height: insets.top }]} />

      <View style={styles.header}>
        <Touchable
          onPress={onDismiss}
          style={styles.closeBtn}
          accessibilityRole="button"
          accessibilityLabel="Close"
        accessibilityState={{}}>
          <Text style={styles.closeIcon}>✕</Text>
        </Touchable>
        <View style={{ flex: 1 }} />
        <Touchable
          onPress={handleRestore}
          style={styles.restoreBtn}
          accessibilityRole="button"
          accessibilityLabel="Restore your lifetime purchase"
        accessibilityState={{}}>
          <Text style={styles.restoreText}>Restore</Text>
        </Touchable>
      </View>

      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        {headline ? (
          <Text style={Typography.largeTitle}>{headline}</Text>
        ) : (
          <Text style={Typography.largeTitle}>
            Simple Rituals<Text style={{ color: Colors.accent }}> Pro</Text>
          </Text>
        )}
        <Text style={[Typography.subheadline, { marginTop: 8, color: Colors.textSecondary, fontStyle: 'normal' }]}>
          {subcopy ?? 'Every ritual pack, including the ones still to come.'}
        </Text>

        <View style={styles.featureList}>
          {(features ?? DEFAULT_FEATURES).map((text) => (
            <FeatureRow key={text} icon="●" text={text} />
          ))}
        </View>

        <PaywallProducts
          isReady={isReady}
          products={products}
          purchasing={purchasing}
          retrying={retrying}
          onPurchase={handlePurchase}
          onRetry={handleRetry}
        />

        <Text style={[Typography.caption, { marginTop: 24, textAlign: 'center', color: Colors.textMuted, lineHeight: 18 }]}>
          {legal ?? DEFAULT_LEGAL}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.cream },
  safeTop: { backgroundColor: Colors.cream },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  closeBtn: {
    width: HitTarget.min,
    height: HitTarget.min,
    borderRadius: HitTarget.min / 2,
    backgroundColor: 'rgba(30,30,30,0.05)',
    alignItems: 'center', justifyContent: 'center',
  },
  closeIcon: { fontSize: 16, color: Colors.textSecondary },
  restoreBtn: {
    minHeight: HitTarget.min,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  restoreText: { ...Typography.captionBold, color: Colors.accentText },
  body: { flex: 1 },
  bodyContent: { padding: Spacing.lg, paddingBottom: 60 },
  featureList: { marginTop: Spacing.xl, gap: 12 },
});
