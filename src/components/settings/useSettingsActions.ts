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

  // A deliberate tap always goes to the store's review page (SIM-228): the App Store
  // write-review form, or the Play listing. The in-app sheet (requestReview) is
  // rationed by the OS and silently declines, so it is kept for app-initiated asks
  // only. openExternal alerts on a missing or unopenable URL; the copy names no
  // store because the same row ships on iOS and Android.
  const rate = () =>
    openExternal(
      writeReviewUrl(StoreReview.storeUrl()),
      'The store link isn’t configured yet.',
    );

  return { restore, openPrivacy, openTerms, contactSupport, rate };
}
