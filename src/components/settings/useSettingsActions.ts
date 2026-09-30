import { Alert } from 'react-native';
import * as StoreReview from 'expo-store-review';
import { useRevenueCat } from '../../revenuecat/provider';
import { ENTITLEMENT_ID } from '../../revenuecat/config';
import { LINKS, openExternal } from '../../config/links';
import { writeReviewUrl } from '../../config/writeReviewUrl';

interface SettingsActions {
  restore: () => Promise<void>;
  openPrivacy: () => Promise<void>;
  openTerms: () => Promise<void>;
  contactSupport: () => Promise<void>;
  rate: () => Promise<void>;
}

/** Store-compliance actions for the Settings screen. */
export function useSettingsActions(): SettingsActions {
  const { restorePurchases } = useRevenueCat();

  const restore = async () => {
    try {
      const info = await restorePurchases();
      const active = Boolean(info.entitlements.active[ENTITLEMENT_ID]);
      Alert.alert(
        active ? 'Purchases restored' : 'Nothing to restore',
        active ? 'Your lifetime Pro access is active again.' : 'No lifetime purchase was found.',
      );
    } catch {
      Alert.alert('Restore failed', 'Please try again.');
    }
  };

  const openPrivacy = () => openExternal(LINKS.privacy, 'The privacy policy link isn’t configured yet.');
  const openTerms = () => openExternal(LINKS.terms, 'The terms link isn’t configured yet.');
  const contactSupport = () => openExternal(LINKS.support, 'Support contact isn’t configured.');

  // A deliberate tap always goes to the App Store review form (SIM-228). The in-app
  // sheet (requestReview) is rationed by iOS and silently declines, so it is kept for
  // app-initiated asks only. openExternal alerts on a missing or unopenable URL.
  const rate = () =>
    openExternal(
      writeReviewUrl(StoreReview.storeUrl()),
      'The App Store link isn’t configured yet.',
    );

  return { restore, openPrivacy, openTerms, contactSupport, rate };
}
