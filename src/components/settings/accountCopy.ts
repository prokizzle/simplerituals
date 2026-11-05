import type { SignedInProvider } from '../../auth/accountStatus';

// Settings > Account copy for signed-in users (goodparts-mal). Kept in one place because it is
// Nick's to approve; tests read these constants, so a wording change edits only this file.

/** The status row a signed-in user sees above Sign out. */
export const SIGNED_IN_COPY: Record<SignedInProvider, string> = {
  apple: 'Signed in with Apple',
  google: 'Signed in with Google',
  other: 'Signed in',
};

export const SIGN_OUT_COPY = {
  row: 'Sign out',
  busyRow: 'Signing out…',
  confirmTitle: 'Sign out?',
  // The lifetime-unlock sentence that followed went with decision 036: nothing is sold, so there
  // is nothing to return. Approved wording, kept for when paid features come back:
  // 'Your lifetime unlock returns when you sign in again or restore.'
  confirmMessage:
    'Your rituals and history stay saved to your account. This phone starts fresh until you sign in again.',
  confirmButton: 'Sign out',
  pendingTitle: 'Still saving',
  pendingMessage: 'Some check-ins have not saved yet. Try again in a moment.',
  failedTitle: 'Could not sign out',
  failedMessage: 'Check your connection and try again.',
} as const;
