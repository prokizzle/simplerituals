import AsyncStorage from '@react-native-async-storage/async-storage';
import { cancelAllReminders } from '../notifications/scheduler';
import { withReminderLock } from '../notifications/reminderLock';
import { useRitualStore } from '../store/ritualStore';
import { notifyAccountReset } from './accountReset';
import { keepInstallStamps } from '../analytics/installStamps';

function resetStore(): void {
  useRitualStore.setState({
    uid: null,
    isAuthenticated: false,
    isSwitching: false,
    isLoading: false,
    error: null,
    activePackId: null,
    completionSyncError: null,
    rituals: { morning: [], afternoon: [], evening: [] },
    completions: {},
    todayCompleted: { morning: [], afternoon: [], evening: [] },
    completionOps: [],
  });
}

/**
 * Forget the account on this phone and return to first run. Shared by account deletion and
 * sign-out (goodparts-mal): neither touches the server here.
 */
export async function clearLocalAccount(): Promise<void> {
  // SIM-252: under the reminder lock, so a reminder change in flight (a switch's
  // recovery reschedule) finishes first and cannot re-add reminders after this cancel.
  // The prefs are cleared inside it too: a change queued behind reads "nudges off".
  // The store reset and the account-reset signal run even when that clean-up fails: by now the
  // account is gone (deleted or signed out), and its rituals must not stay on screen. The
  // failure still propagates so the caller can report it.
  try {
    await withReminderLock(async () => {
      await cancelAllReminders();
      // Everything the account left on the phone, except the install's telemetry day stamps.
      await keepInstallStamps(() => AsyncStorage.clear());
    });
  } finally {
    resetStore();
    // SIM-246: App read the onboarding flag and signed in once, at mount. Without this the
    // user was left on an empty list with no account and no way to add a ritual.
    notifyAccountReset();
  }
}
