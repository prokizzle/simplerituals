import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isGoogleConfigured } from '../../auth/googleConfig';
import { deleteAllUserData, deleteAuthUser } from '../../backend/dataReset';
import { auth } from '../../firebase/config';
import {
  accountProvider,
  runAccountDeletion,
  type DeletionStage,
} from '../../firebase/accountDeletion';
import {
  reportDeletionFailure,
  type DeletionFailureStep,
} from '../../firebase/reportDeletionFailure';
import { revokeAppleAuthorizationCode } from '../../firebase/appleRevocation';
import { cancelAllReminders } from '../../notifications/scheduler';
import { withReminderLock } from '../../notifications/reminderLock';
import { notifyAccountReset } from '../../account/accountReset';
import { useRitualStore } from '../../store/ritualStore';
import { DELETE_TIMEOUT_MS, withSingleFlightTimeout } from '../../store/writeTimeout';

type DeleteStage = DeletionStage | 'idle' | 'awaiting-google';

interface DeleteData {
  busy: boolean;
  confirmDelete: () => void;
  googleReauthVisible: boolean;
  continueWithGoogle: (idToken: string) => void;
  cancelGoogle: () => void;
  handleGoogleError: (error: unknown) => void;
}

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

/** Complete account deletion with provider reauthentication before data loss. */
export function useDeleteData(): DeleteData {
  const [stage, setStage] = useState<DeleteStage>('idle');
  const deleting = useRef(false);
  const failingStep = useRef<DeletionFailureStep>('unknown');

  const runDelete = useCallback(async (googleIdToken?: string) => {
    if (deleting.current) return;
    const user = auth?.currentUser;
    const uid = useRitualStore.getState().uid;
    if (!user || !uid || user.uid !== uid) {
      Alert.alert('Not signed in', 'Could not verify your account. Please try again.');
      setStage('idle');
      return;
    }
    deleting.current = true;
    failingStep.current = 'unknown';
    try {
      await runAccountDeletion({
        user,
        googleIdToken,
        revokeApple: revokeAppleAuthorizationCode,
        // Both remote steps run under a deadline. Firestore's RN build keeps
        // writes in memory only, so an offline delete never settles and the
        // await below would hang forever — leaving `busy` stuck true, the
        // Settings row untappable, and the catch that shows "Deletion
        // incomplete" unreached. A rejection is a worse outcome than success
        // but a far better one than silence.
        deleteData: (id) => withSingleFlightTimeout(
          `delete-data:${id}`,
          () => deleteAllUserData(id),
          DELETE_TIMEOUT_MS,
        ),
        deleteAuthUser: (u) => withSingleFlightTimeout(
          `delete-auth:${u.uid}`,
          () => deleteAuthUser(u),
          DELETE_TIMEOUT_MS,
        ),
        clearLocalData: async () => {
          // SIM-252: under the reminder lock, so a reminder change in flight (a switch's
          // recovery reschedule) finishes first and cannot re-add reminders after this cancel.
          // The prefs are cleared inside it too: a change queued behind reads "nudges off".
          await withReminderLock(async () => {
            await cancelAllReminders();
            await AsyncStorage.clear();
          });
          resetStore();
          // SIM-246: App read the onboarding flag and signed in once, at mount. Without this the
          // user was left on an empty list with no account and no way to add a ritual.
          notifyAccountReset();
        },
        onStage: (nextStage) => {
          if (nextStage !== 'failed' && nextStage !== 'succeeded') {
            failingStep.current = nextStage;
          }
          setStage(nextStage);
        },
      });
      Alert.alert('Account deleted', 'Your rituals, history, and account have been removed.');
      setStage('idle');
    } catch (error) {
      setStage('idle');
      if ((error as { code?: string })?.code === 'ERR_REQUEST_CANCELED') return;
      reportDeletionFailure(failingStep.current, error);
      Alert.alert(
        'Deletion incomplete',
        'Your account was not fully deleted. Check your connection and try again.',
      );
    } finally {
      deleting.current = false;
      failingStep.current = 'unknown';
    }
  }, []);

  const beginDelete = useCallback(() => {
    const user = auth?.currentUser;
    if (!user) {
      Alert.alert('Not signed in', 'Could not verify your account. Please try again.');
      return;
    }
    try {
      if (accountProvider(user) === 'google') {
        if (!isGoogleConfigured) {
          Alert.alert(
            'Google sign-in unavailable',
            'This build cannot verify your Google account. Please contact support.',
          );
          return;
        }
        setStage('awaiting-google');
        return;
      }
      void runDelete();
    } catch (error) {
      reportDeletionFailure('unknown', error);
      Alert.alert('Deletion unavailable', (error as Error).message);
    }
  }, [runDelete]);

  const confirmDelete = useCallback(() => {
    if (stage !== 'idle') return;
    Alert.alert(
      'Delete account?',
      'This permanently removes your account, rituals, completions, and history. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: beginDelete },
      ],
    );
  }, [beginDelete, stage]);

  const handleGoogleError = useCallback((error: unknown) => {
    setStage('idle');
    if ((error as { code?: string })?.code === 'ERR_REQUEST_CANCELED') return;
    reportDeletionFailure('reauthenticating', error);
    Alert.alert('Verification failed', 'Could not verify your Google account. Please try again.');
  }, []);

  return {
    busy: stage !== 'idle' && stage !== 'awaiting-google',
    confirmDelete,
    googleReauthVisible: stage === 'awaiting-google',
    continueWithGoogle: (idToken) => {
      if (stage === 'awaiting-google') void runDelete(idToken);
    },
    cancelGoogle: () => setStage('idle'),
    handleGoogleError,
  };
}
