import React from 'react';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

interface UpdateBannerInsetScopeProps {
  /** Whether the banner is showing above this content. */
  active: boolean;
  children: React.ReactNode;
}

/**
 * The content under a showing banner. The banner has already padded for the top
 * inset, so whatever reads `useSafeAreaInsets` below it (TodayTab's spacer, the
 * onboarding header, Settings) sees a zero top inset and does not pad twice.
 */
export function UpdateBannerInsetScope({ active, children }: UpdateBannerInsetScopeProps) {
  const insets = useSafeAreaInsets();
  if (!active) return <>{children}</>;
  return (
    <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
}
