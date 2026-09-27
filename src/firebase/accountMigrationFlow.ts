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

let pendingSourceRefreshTail: Promise<void> = Promise.resolve();
let pendingSourceRefreshToken = 0;

export async function drainPendingMigrationRefreshes(): Promise<void> {
  pendingSourceRefreshToken += 1;
  await pendingSourceRefreshTail.catch(() => {});
}

export async function restoreMigrationSource(
  journal: MigrationJournal,
  { clearJournal = true }: RecoveryOptions = {},
): Promise<void> {
  await writeAccountSnapshot(journal.sourceUid, journal.snapshot);
  if (!await verifyAccountSnapshot(journal.sourceUid, journal.snapshot)) {
    throw new Error('Could not restore rituals after account switch failed');
  }
  if (clearJournal) {
    await drainPendingMigrationRefreshes();
    await clearMigrationJournal();
  }
}

export async function refreshPendingMigrationSource(uid: string): Promise<void> {
  const token = ++pendingSourceRefreshToken;
  const refresh = pendingSourceRefreshTail.catch(() => {}).then(async () => {
    const journal = await loadMigrationJournal();
    if (!journal || journal.sourceUid !== uid) return;
    const snapshot = await readAccountSnapshot(uid);
    if (token !== pendingSourceRefreshToken) return;
    await saveMigrationJournal({ ...journal, snapshot });
  });
  const bounded = withWriteTimeout(refresh);
  pendingSourceRefreshTail = bounded.catch(() => {});
  return bounded;
}

export async function finishAccountMigration(
  destinationUid: string,
  journal: MigrationJournal,
  { clearJournal = true }: RecoveryOptions = {},
): Promise<void> {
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
  if (clearJournal) await clearMigrationJournal();
}

export async function resumePendingAccountMigration(uid: string): Promise<void> {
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
}
