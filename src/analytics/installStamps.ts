import AsyncStorage from '@react-native-async-storage/async-storage';

/** The day the last `daily_snapshot` went, and the day this install first ran (decision 035). */
export const SNAPSHOT_DAY_KEY = 'analytics.snapshotDay';
export const FIRST_SEEN_DAY_KEY = 'analytics.firstSeenDay';

const INSTALL_STAMP_KEYS = [SNAPSHOT_DAY_KEY, FIRST_SEEN_DAY_KEY] as const;

/**
 * Runs `clear` (which empties AsyncStorage) and writes the install's telemetry stamps back. They
 * describe the phone, not the account: a sign-out or deletion must not turn the same install into
 * a new one or send a second snapshot that day (Copilot on #1390). Both are day ids, never
 * anything about the account. A failed read or write-back only costs a duplicate snapshot, so
 * neither fails the reset.
 */
export async function keepInstallStamps(clear: () => Promise<void>): Promise<void> {
  let kept: Array<[string, string]> = [];
  try {
    const pairs = await Promise.all(INSTALL_STAMP_KEYS.map(async (key) => [key, await AsyncStorage.getItem(key)] as const));
    kept = pairs.filter((pair): pair is readonly [typeof pair[0], string] => pair[1] !== null).map(([k, v]) => [k, v]);
  } catch {
    // Nothing to keep; the reset goes ahead.
  }
  await clear();
  try {
    await Promise.all(kept.map(([key, value]) => AsyncStorage.setItem(key, value)));
  } catch {
    // Telemetry never fails an account reset.
  }
}
