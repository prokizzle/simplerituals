/**
 * Store-account wording for the paywall's legal line.
 *
 * Pure and OS-taking rather than a `Platform.select` inside the component: under
 * the react-native-web test alias `Platform.OS` is always `'web'`, so a component
 * test can only ever reach the fallback branch and the iOS wording — the one that
 * actually ships — would go unverified.
 */
export function storeAccountLabel(os: string): string {
  // "Apple ID" was retired in favour of "Apple Account"; the App Store
  // description says "charged once to your Apple Account", so this must agree.
  if (os === 'ios') return 'Apple Account';
  if (os === 'android') return 'Google Play account';
  return 'app store account';
}

export function defaultLegalCopy(os: string): string {
  return `A one-time purchase, charged to your ${storeAccountLabel(os)}. `
    + 'Lifetime access is yours to keep. Restore anytime on a new device.';
}
