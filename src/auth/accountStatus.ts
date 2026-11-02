/** The account a signed-in user is linked to, as Settings names it. */
export type SignedInProvider = 'apple' | 'google' | 'other';

interface AuthUserLike {
  isAnonymous: boolean;
  providerData: readonly { providerId: string }[];
}

/**
 * Which account Settings says the user is signed in with (goodparts-mal), or null for an
 * anonymous user or none. Apple wins when both are linked, the order account deletion uses.
 * A linked user with a provider this app does not offer is still signed in: 'other' keeps
 * Sign out on screen for them rather than hiding the account.
 */
export function signedInProvider(user: AuthUserLike | null | undefined): SignedInProvider | null {
  if (!user || user.isAnonymous) return null;
  const has = (id: string) => user.providerData.some(({ providerId }) => providerId === id);
  if (has('apple.com')) return 'apple';
  if (has('google.com')) return 'google';
  return 'other';
}
