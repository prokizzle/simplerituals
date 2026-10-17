import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TimeOfDay } from '../data/rituals';
import type { EnabledWindows } from './scheduler';
import { reportStorageFailure } from '../utils/storageFailures';

const ENABLED_KEY = 'simplerituals.notificationsEnabled';
const WINDOWS_KEY = 'simplerituals.enabledWindows';
/**
 * Marks a saved window set as one this version wrote or has already repaired (SIM-241).
 *
 * Every 1.0.x onboarding saved only its first ritual's window as on, and no released build let a
 * person turn a single window off, so a set saved without this marker is that bug rather than a
 * choice. getEnabledWindows replaces such a set with all on, once. A set saved with the marker
 * (from onboarding now, or a per-window switch later) is the person's and is kept as it is.
 */
const WINDOWS_VERSION_KEY = 'simplerituals.enabledWindowsVersion';
const WINDOWS_VERSION = '2';

/** Every part of the day on. Locked windows are filtered out at schedule time, never here. */
export const ALL_WINDOWS_ON: EnabledWindows = Object.freeze({ morning: true, afternoon: true, evening: true });
const ALL_ON = ALL_WINDOWS_ON;

export function windowSetToRecord(set: Set<TimeOfDay>): EnabledWindows {
  return {
    morning: set.has('morning'),
    afternoon: set.has('afternoon'),
    evening: set.has('evening'),
  };
}

export async function getNotificationsEnabled(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(ENABLED_KEY)) === 'true';
  } catch (error) {
    reportStorageFailure('prefs.notificationsEnabled.read', error);
    return false;
  }
}

export async function setNotificationsEnabled(value: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(ENABLED_KEY, value ? 'true' : 'false');
  } catch (error) {
    // Best effort: the switch only claims what the scheduler achieved (useNudgesToggle).
    reportStorageFailure('prefs.notificationsEnabled.write', error);
  }
}

export async function getEnabledWindows(): Promise<EnabledWindows> {
  try {
    const raw = await AsyncStorage.getItem(WINDOWS_KEY);
    if (!raw) return { ...ALL_ON };
    if ((await AsyncStorage.getItem(WINDOWS_VERSION_KEY)) !== WINDOWS_VERSION) {
      // Written by a 1.0.x onboarding: repair it once (see WINDOWS_VERSION_KEY).
      await setEnabledWindows({ ...ALL_ON });
      return { ...ALL_ON };
    }
    return { ...ALL_ON, ...(JSON.parse(raw) as Partial<EnabledWindows>) };
  } catch (error) {
    // An unreadable or corrupt set falls back to every window on.
    reportStorageFailure('prefs.enabledWindows.read', error);
    return { ...ALL_ON };
  }
}

/** Resolves true when the set was saved. Never throws. */
export async function setEnabledWindows(windows: EnabledWindows): Promise<boolean> {
  try {
    await AsyncStorage.setItem(WINDOWS_KEY, JSON.stringify(windows));
    await AsyncStorage.setItem(WINDOWS_VERSION_KEY, WINDOWS_VERSION);
    return true;
  } catch (error) {
    // Best effort: an unsaved set reads back as the default next time. The Settings switch
    // checks the result so it never shows a choice that was not saved (useWindowReminders).
    reportStorageFailure('prefs.enabledWindows.write', error);
    return false;
  }
}
