import AsyncStorage from '@react-native-async-storage/async-storage';
import { reportStorageFailure } from './storageFailures';

const KEY = 'simplerituals.onboardingComplete';

/** Whether the user has finished (or skipped) onboarding on this device. */
export async function isOnboardingComplete(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === 'true';
  } catch (error) {
    reportStorageFailure('onboarding.complete.read', error);
    return false;
  }
}

export async function markOnboardingComplete(): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, 'true');
  } catch (error) {
    // Best effort; worst case onboarding shows once more.
    reportStorageFailure('onboarding.complete.write', error);
  }
}
