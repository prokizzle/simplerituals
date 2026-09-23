import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'simplerituals.onboardingComplete';

/** Whether the user has finished (or skipped) onboarding on this device. */
export async function isOnboardingComplete(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === 'true';
  } catch {
    return false;
  }
}

export async function markOnboardingComplete(): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, 'true');
  } catch {
    // best-effort; worst case onboarding shows once more
  }
}
