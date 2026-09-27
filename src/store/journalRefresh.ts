import { refreshPendingMigrationSource } from '../firebase/accountMigrationFlow';
import { reportHandledError } from '../utils/reportHandledError';

export async function refreshSourceJournal(
  uid: string,
  source: string,
  context?: Record<string, unknown>,
): Promise<void> {
  try {
    await refreshPendingMigrationSource(uid);
  } catch (error) {
    reportHandledError('Pending migration journal refresh failed', error, { uid, source, ...context });
    void refreshPendingMigrationSource(uid).catch((retryError) => {
      reportHandledError('Pending migration journal refresh retry failed', retryError, { uid, source, ...context });
    });
  }
}
