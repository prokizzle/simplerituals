import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRitualStore } from '../store/ritualStore';
import { getTodayId } from '../utils/ritualUtils';
import { track } from './analytics';
import { daysBetween, installAgeBucket, installDay, snapshotCounts } from './dailySnapshot';
import { FIRST_SEEN_DAY_KEY, SNAPSHOT_DAY_KEY } from './installStamps';

export { FIRST_SEEN_DAY_KEY, SNAPSHOT_DAY_KEY };

let inFlight = false;

const hasRitual = (rituals: Readonly<Record<string, readonly unknown[]>>): boolean =>
  Object.values(rituals).some((list) => list.length > 0);

/** Stamps the day this install first ran, once; later calls leave it alone. */
async function firstSeenDay(today: string): Promise<string> {
  const stored = await AsyncStorage.getItem(FIRST_SEEN_DAY_KEY);
  if (stored) return stored;
  await AsyncStorage.setItem(FIRST_SEEN_DAY_KEY, today);
  return today;
}

/** First sight on its own, so an install left in onboarding is still dated from its first open. */
export async function noteFirstSeen(): Promise<void> {
  try {
    await firstSeenDay(getTodayId());
  } catch {
    // Telemetry never interrupts the app.
  }
}

/**
 * `daily_snapshot` once per install per day (decision 035): how many rituals sit in each part of
 * the day and tier, and how old the install is, in buckets. Sent on the first open of a day with
 * the library loaded and at least one ritual in it. The day is stamped
 * before the event goes, so a second trigger the same day sends nothing; a failed stamp sends
 * nothing.
 */
export async function sendDailySnapshotIfDue(): Promise<void> {
  if (inFlight) return;
  inFlight = true;
  try {
    const { rituals, completions, isLoading, uid, error, addsInFlight } = useRitualStore.getState();
    // A failed read leaves `uid` set and loading done with an error: its counts are empty or
    // stale, and stamping the day would stop the retry's real snapshot (Copilot on #1390).
    if (isLoading || !uid || error) return;
    // Offline, Firestore's eager-GC memory cache answers a cold start's reads with an empty library
    // and no error, so an empty library may be a read that never reached the server. Wait for one
    // with a ritual in it rather than stamp the day with zeros (Copilot on #1390).
    if (!hasRitual(rituals)) return;
    // A custom ritual is shown before its save settles; wait so a rolled-back add is never
    // counted and stamped for the day (Sentry and Copilot on #1390).
    if (addsInFlight > 0) return;
    const today = getTodayId();
    if ((await AsyncStorage.getItem(SNAPSHOT_DAY_KEY)) === today) return;
    const firstSeen = await firstSeenDay(today);
    // The completion record can date the install earlier than first sight. Keep that earlier day
    // as the baseline, so an account reset that removes the record cannot make the install younger.
    const since = installDay(firstSeen, Object.keys(completions));
    if (since !== firstSeen) await AsyncStorage.setItem(FIRST_SEEN_DAY_KEY, since);
    await AsyncStorage.setItem(SNAPSHOT_DAY_KEY, today);
    const age = daysBetween(since, today);
    track('daily_snapshot', { ...snapshotCounts(rituals), days_since_install: installAgeBucket(age) });
  } catch {
    // Telemetry never interrupts the app; the next open tries again.
  } finally {
    inFlight = false;
  }
}

/**
 * The foreground path: App's refresh runs first, so a later day's snapshot counts the library it
 * reloads, not the one held before it (Copilot on #1390). The refresh catches its own failures; the
 * snapshot is tried either way.
 */
export async function refreshThenSnapshot(refresh: () => Promise<void>): Promise<void> {
  try {
    await refresh();
  } finally {
    await sendDailySnapshotIfDue();
  }
}

/**
 * Mounted at the app shell (App), not with the feed: first sight is stamped at once, and the
 * snapshot goes as soon as the library has loaded. A return to the foreground on a later day goes
 * through `refreshThenSnapshot`, from App's own foreground listener.
 */
export function useDailySnapshotTelemetry(): void {
  // The first ritual counts too: a fresh install is loaded while its library is still empty, and
  // onboarding fills it without loading again (Sentry on #1390).
  const ready = useRitualStore(
    (state) =>
      !state.isLoading && state.uid !== null && !state.error && state.addsInFlight === 0 && hasRitual(state.rituals),
  );
  useEffect(() => {
    void noteFirstSeen();
  }, []);
  useEffect(() => {
    if (ready) void sendDailySnapshotIfDue();
  }, [ready]);
}
