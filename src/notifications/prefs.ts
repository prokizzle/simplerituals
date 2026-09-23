import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TimeOfDay } from '../data/rituals';
import type { EnabledWindows } from './scheduler';

const ENABLED_KEY = 'simplerituals.notificationsEnabled';
const WINDOWS_KEY = 'simplerituals.enabledWindows';
const ALL_ON: EnabledWindows = { morning: true, afternoon: true, evening: true };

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
  } catch {
    return false;
  }
}

export async function setNotificationsEnabled(value: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(ENABLED_KEY, value ? 'true' : 'false');
  } catch {
    // best-effort
  }
}

export async function getEnabledWindows(): Promise<EnabledWindows> {
  try {
    const raw = await AsyncStorage.getItem(WINDOWS_KEY);
    if (!raw) return { ...ALL_ON };
    return { ...ALL_ON, ...(JSON.parse(raw) as Partial<EnabledWindows>) };
  } catch {
    return { ...ALL_ON };
  }
}

export async function setEnabledWindows(windows: EnabledWindows): Promise<void> {
  try {
    await AsyncStorage.setItem(WINDOWS_KEY, JSON.stringify(windows));
  } catch {
    // best-effort
  }
}
