import { useEffect, useRef } from 'react';
import { onAccountReset } from './accountReset';

interface Recovery {
  /** The store's initialize(): with no current user it signs in a fresh anonymous account. */
  initialize: () => unknown;
  /** Puts onboarding back on screen. */
  showOnboarding: () => void;
}

/** SIM-246: after an account is deleted, return to first run instead of an empty, account-less list. */
export function useAccountResetRecovery(recovery: Recovery): void {
  const latest = useRef(recovery);
  latest.current = recovery;
  useEffect(
    () =>
      onAccountReset(() => {
        latest.current.showOnboarding();
        void latest.current.initialize();
      }),
    [],
  );
}
