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

export async function restoreMigrationSource(journal: MigrationJournal): Promise<void> {
  await writeAccountSnapshot(journal.sourceUid, journal.snapshot);
  if (!await verifyAccountSnapshot(journal.sourceUid, journal.snapshot)) {
    throw new Error('Could not restore rituals after account switch failed');
  }
  await clearMigrationJournal();
}

export async function finishAccountMigration(
  destinationUid: string,
  journal: MigrationJournal,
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
  await clearMigrationJournal();
}

export async function resumePendingAccountMigration(uid: string): Promise<void> {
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
