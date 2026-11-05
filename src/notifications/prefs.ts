import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TimeOfDay } from '../data/rituals';
import type { EnabledWindows } from './scheduler';
import { reportStorageFailure } from '../utils/storageFailures';
import { isOnboardingComplete } from '../utils/onboardingStorage';

const ENABLED_KEY = 'simplerituals.notificationsEnabled';
const WINDOWS_KEY = 'simplerituals.enabledWindows';
/**
 * Marks a saved window set as one this version wrote or has already carried over.
 *
 * - No marker: written by a 1.0.x onboarding, which saved only its first ritual's window as on
 *   (SIM-241). The person was reminded in the morning, the one free window, and nothing else.
 * - '2': written while afternoon and evening were sold (SIM-241 to goodparts-je8r). Every window
 *   was saved as on, but only morning was ever scheduled, and a locked window showed no switch,
 *   so the afternoon and evening values were never the person's choice.
 * - '3': written since every part of the day became free (decision 036). It is the person's.
 *
 * getEnabledWindows carries an older set over once: morning as it was, afternoon and evening
 * off. Opening those windows must not start reminders nobody agreed to; the person turns them
 * on in Settings.
 */
const WINDOWS_VERSION_KEY = 'simplerituals.enabledWindowsVersion';
const WINDOWS_VERSION = '3';
const PAID_ERA_VERSION = '2';

/** Every part of the day on: a new install's reminders, which onboarding previews in full. */
export const ALL_WINDOWS_ON: EnabledWindows = Object.freeze({ morning: true, afternoon: true, evening: true });
/** What a person who agreed to reminders before decision 036 was ever sent. */
const MORNING_ONLY: EnabledWindows = Object.freeze({ morning: true, afternoon: false, evening: false });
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

/** A saved set, only if it is an object with a boolean for every part of the day. */
function parseWindows(raw: string): EnabledWindows | null {
  const value: unknown = JSON.parse(raw);
  if (typeof value !== 'object' || value === null) return null;
  const set = value as Record<string, unknown>;
  const windows: TimeOfDay[] = ['morning', 'afternoon', 'evening'];
  if (!windows.every((window) => typeof set[window] === 'boolean')) return null;
  return { morning: set.morning, afternoon: set.afternoon, evening: set.evening } as EnabledWindows;
}

export async function getEnabledWindows(): Promise<EnabledWindows> {
  try {
    const raw = await AsyncStorage.getItem(WINDOWS_KEY);
    if (!raw) {
      // Every way out of onboarding saves a set since decision 036, so a finished onboarding
      // with none saved is an older install (a skipped setup, or nudges turned on in Settings):
      // it was only ever sent the morning. A new install, before onboarding, is all on.
      if (!(await isOnboardingComplete())) return { ...ALL_ON };
      await setEnabledWindows({ ...MORNING_ONLY });
      return { ...MORNING_ONLY };
    }
    const version = await AsyncStorage.getItem(WINDOWS_VERSION_KEY);
    const saved = parseWindows(raw);
    if (!saved) throw new Error('Saved reminder windows are not a window set');
    if (version === WINDOWS_VERSION) return saved;
    // Saved before decision 036: carry it over once (see WINDOWS_VERSION_KEY).
    const carried: EnabledWindows = version === PAID_ERA_VERSION
      ? { ...MORNING_ONLY, morning: saved.morning }
      : { ...MORNING_ONLY };
    await setEnabledWindows(carried);
    return carried;
  } catch (error) {
    // An unreadable or corrupt set may be an older one, so it falls back to what every older
    // version sent: the morning alone. It can under-remind, never add a reminder.
    reportStorageFailure('prefs.enabledWindows.read', error);
    return { ...MORNING_ONLY };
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
