import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { clearLocalAccount } from '../../account/clearLocalAccount';
import { settlePendingAccountMigration } from '../../backend/accountMigrationState';
import { signOutAccount } from '../../backend/signOut';
import { hasAnyPendingWrite } from '../../store/completionWriteQueue';
import { useRitualStore } from '../../store/ritualStore';
import { reportHandledError } from '../../utils/reportHandledError';
import { SIGN_OUT_COPY } from './accountCopy';

interface SignOut {
  busy: boolean;
  confirmSignOut: () => void;
}

/**
 * Work that signing out now would lose: a pack switch, a check-in the server has not confirmed,
 * or any ritual write still in flight. All are written as the signed-in uid, and a write that
 * outlived its deadline still updates the store when it lands, which after the reset would put
 * the old account's ritual into the fresh one (Copilot on #1335).
 */
function hasUnsavedWork(): boolean {
  const { isSwitching, completionOps } = useRitualStore.getState();
  return isSwitching || completionOps.some((op) => op.status !== 'done') || hasAnyPendingWrite();
}

const showPending = () => Alert.alert(SIGN_OUT_COPY.pendingTitle, SIGN_OUT_COPY.pendingMessage);

/** Sign out of a linked account (goodparts-mal). Keeps the account; forgets it on this phone. */
export function useSignOut(): SignOut {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const runSignOut = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      // An unfinished account switch keeps its only copy of the moved rituals in AsyncStorage,
      // which the clean-up below clears. Finish it first, or keep it and refuse.
      const uid = useRitualStore.getState().uid;
      if (!uid || !await settlePendingAccountMigration(uid) || hasUnsavedWork()) {
        showPending();
        return;
      }
      try {
        // Session first: if this fails, nothing on the phone has been touched.
        await signOutAccount();
      } catch (error) {
        reportHandledError('Sign-out failed', error);
        Alert.alert(SIGN_OUT_COPY.failedTitle, SIGN_OUT_COPY.failedMessage);
        return;
      }
      try {
        await clearLocalAccount();
      } catch (error) {
        // The store is already reset and onboarding is back (clearLocalAccount's finally);
        // only storage or reminder clean-up failed, and the next launch starts fresh anyway.
        reportHandledError('Sign-out local clean-up failed', error);
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  const confirmSignOut = useCallback(() => {
    if (running.current) return;
    if (hasUnsavedWork()) {
      showPending();
      return;
    }
    Alert.alert(SIGN_OUT_COPY.confirmTitle, SIGN_OUT_COPY.confirmMessage, [
      { text: 'Cancel', style: 'cancel' },
      { text: SIGN_OUT_COPY.confirmButton, onPress: () => { void runSignOut(); } },
    ]);
  }, [runSignOut]);

  return { busy, confirmSignOut };
}
