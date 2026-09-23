import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL } from 'react-native-purchases';

// Public RevenueCat SDK key, per platform, from app config (EXPO_PUBLIC_*).
// No hardcoded/sandbox fallback: if the key is missing, RevenueCat is left
// unconfigured and the paywall reports itself unavailable rather than silently
// running against a sandbox/test project in production.
const API_KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_RC_IOS_KEY,
  android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY,
  default: undefined,
});

export const isRevenueCatConfigured = Boolean(API_KEY);

export const ENTITLEMENT_ID = 'Simple Rituals Pro';

/** Configure RevenueCat. Returns false (and no-ops) when no key is set. */
export function configureRevenueCat(): boolean {
  if (!API_KEY) {
    console.warn('RevenueCat key missing (EXPO_PUBLIC_RC_IOS_KEY / _ANDROID_KEY). Purchases disabled.');
    return false;
  }
  Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.DEBUG : LOG_LEVEL.WARN);
  Purchases.configure({ apiKey: API_KEY });
  return true;
}
