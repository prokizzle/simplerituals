import React from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { Spacing, Radius } from '../design-tokens/spacing';

interface PaywallProductsProps {
  isReady: boolean;
  products: PurchasesPackage[];
  purchasing: boolean;
  retrying: boolean;
  onPurchase: (pkg: PurchasesPackage) => void;
  onRetry: () => void;
}

export function PaywallProducts({
  isReady,
  products,
  purchasing,
  retrying,
  onPurchase,
  onRetry,
}: PaywallProductsProps) {
  if (!isReady) {
    return <ActivityIndicator style={{ marginTop: 40 }} color={Colors.accent} />;
  }

  if (products.length > 0) {
    return (
      <View style={styles.productList}>
        {products.map((pkg) => (
          <TouchableOpacity
            key={pkg.identifier}
            style={styles.productCard}
            onPress={() => onPurchase(pkg)}
            disabled={purchasing}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Unlock lifetime access for ${pkg.product.priceString}, a one-time purchase`}
            accessibilityState={{ disabled: purchasing, busy: purchasing }}
            aria-busy={purchasing}
          >
            <View style={styles.productLeft}>
              <Text style={styles.productTitle}>Lifetime</Text>
              <Text style={styles.productPrice}>{pkg.product.priceString}</Text>
            </View>
            <View style={[styles.productBtn, { backgroundColor: Colors.accent }]}>
              <Text style={styles.productBtnText}>{purchasing ? '...' : 'Unlock'}</Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.emptyState}>
      <Text style={[Typography.subheadline, { textAlign: 'center', color: 'rgba(30,30,30,0.55)' }]}>
        Couldn’t load plans. Check your connection and try again.
      </Text>
      <TouchableOpacity
        style={styles.retryBtn}
        onPress={onRetry}
        disabled={retrying}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Retry loading the plans"
        accessibilityState={{ disabled: retrying, busy: retrying }}
        aria-busy={retrying}
      >
        <Text style={styles.retryText}>{retrying ? 'Retrying…' : 'Retry'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  productList: { marginTop: Spacing.xl, gap: 10 },
  productCard: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radius.md, padding: Spacing.md,
    borderWidth: 0.5, borderColor: Colors.hairline,
    gap: Spacing.sm,
  },
  productLeft: { flex: 1 },
  productTitle: { ...Typography.headline, color: '#1A1A1A' },
  productPrice: { ...Typography.body, color: 'rgba(30,30,30,0.6)', marginTop: 2 },
  productBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: Radius.pill },
  productBtnText: { fontFamily: Typography.bodyMedium.fontFamily, fontSize: 14, fontWeight: '700', color: Colors.white },
  emptyState: { marginTop: 40, alignItems: 'center', gap: 16 },
  retryBtn: {
    paddingHorizontal: 24, paddingVertical: 12, borderRadius: Radius.pill,
    borderWidth: 1, borderColor: Colors.accent,
  },
  retryText: { ...Typography.bodyMedium, color: Colors.accentText, fontWeight: '700' },
});
