import {
  clearMigrationJournal,
  loadMigrationJournal,
  mergeAccountSnapshots,
  readAccountSnapshot,
  saveMigrationJournal,
  verifyAccountSnapshot,
  writeAccountSnapshot,
  type MigrationJournal,
} from './accountMigration';
import { withWriteTimeout } from '../store/writeTimeout';

interface RecoveryOptions {
  clearJournal?: boolean;
}

let pendingJournalWriteTail: Promise<void> = Promise.resolve();
let pendingSourceRefreshToken = 0;
let migrationRefreshPauseCount = 0;
const pendingSourceRefreshes = new Set<Promise<void>>();

async function withMigrationRefreshesPaused<T>(action: () => Promise<T>): Promise<T> {
  migrationRefreshPauseCount += 1;
  try {
    return await action();
  } finally {
    migrationRefreshPauseCount -= 1;
  }
}

export async function drainPendingMigrationRefreshes(): Promise<void> {
  pendingSourceRefreshToken += 1;
  await Promise.all([...pendingSourceRefreshes].map((refresh) => refresh.catch(() => {})));
  await pendingJournalWriteTail.catch(() => {});
}

export async function restoreMigrationSource(
  journal: MigrationJournal,
  { clearJournal = true }: RecoveryOptions = {},
): Promise<void> {
  await withMigrationRefreshesPaused(async () => {
    await writeAccountSnapshot(journal.sourceUid, journal.snapshot);
    if (!await verifyAccountSnapshot(journal.sourceUid, journal.snapshot)) {
      throw new Error('Could not restore rituals after account switch failed');
    }
    if (clearJournal) {
      await drainPendingMigrationRefreshes();
      await clearMigrationJournal();
    }
  });
}

export async function refreshPendingMigrationSource(uid: string): Promise<void> {
  if (migrationRefreshPauseCount > 0) return;
  const token = ++pendingSourceRefreshToken;
  const refresh = (async () => {
    const journal = await loadMigrationJournal();
    if (!journal || journal.sourceUid !== uid) return;
    const snapshot = await readAccountSnapshot(uid);
    if (token !== pendingSourceRefreshToken) return;
    const save = pendingJournalWriteTail.catch(() => {}).then(async () => {
      if (token !== pendingSourceRefreshToken) return;
      await saveMigrationJournal({ ...journal, snapshot });
    });
    pendingJournalWriteTail = save.catch(() => {});
    await save;
  })();
  let tracked!: Promise<void>;
  tracked = refresh.finally(() => pendingSourceRefreshes.delete(tracked));
  pendingSourceRefreshes.add(tracked);
  return withWriteTimeout(tracked);
}

export async function finishAccountMigration(
  destinationUid: string,
  journal: MigrationJournal,
  { clearJournal = true }: RecoveryOptions = {},
): Promise<void> {
  await withMigrationRefreshesPaused(async () => {
    await drainPendingMigrationRefreshes();
    const existing = await readAccountSnapshot(destinationUid);
    const merged = mergeAccountSnapshots(journal.snapshot, existing);
    await writeAccountSnapshot(destinationUid, merged);
    if (!await verifyAccountSnapshot(destinationUid, merged)) {
      throw new Error('Could not verify migrated account data');
    }
    const { isRevenueCatConfigured } = await import('../revenuecat/config');
    if (isRevenueCatConfigured) {
      const { default: Purchases } = await import('react-native-purchases');
      await Purchases.logIn(destinationUid);
    }
    if (clearJournal) {
      await drainPendingMigrationRefreshes();
      await clearMigrationJournal();
    }
  });
}

export async function resumePendingAccountMigration(uid: string): Promise<void> {
  await withMigrationRefreshesPaused(async () => {
    await drainPendingMigrationRefreshes();
    const journal = await loadMigrationJournal();
    if (!journal) return;
    if (uid === journal.sourceUid) {
      await restoreMigrationSource(journal);
      return;
    }
    if (journal.destinationUid && journal.destinationUid !== uid) return;
    const resumed = { ...journal, destinationUid: uid, stage: 'switched' as const };
    await saveMigrationJournal(resumed);
    await finishAccountMigration(uid, resumed);
  });
}
