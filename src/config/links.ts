import { Alert, Linking } from 'react-native';
import Constants from 'expo-constants';

interface LinksExtra {
  legal?: { privacyUrl?: string; termsUrl?: string };
  supportEmail?: string;
}

const extra = (Constants.expoConfig?.extra ?? {}) as LinksExtra;

export const APP_VERSION = Constants.expoConfig?.version ?? '';

// Legal URLs come from app config (extra.legal) so they aren't faked; the rows
// guard against an unset value. Support falls back to the public support address.
export const LINKS = {
  privacy: extra.legal?.privacyUrl ?? '',
  terms: extra.legal?.termsUrl ?? '',
  support: `mailto:${extra.supportEmail ?? 'support@feelingmindful.com'}?subject=${encodeURIComponent('Simple Rituals support')}`,
};

export async function openExternal(url: string, missingMessage: string): Promise<void> {
  if (!url) {
    Alert.alert('Not available', missingMessage);
    return;
  }
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Could not open link', 'Please try again later.');
  }
}
