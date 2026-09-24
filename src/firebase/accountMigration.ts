import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, doc, getDocsFromServer, setDoc } from 'firebase/firestore';
import type { TimeOfDay } from '../data/rituals';
import { inferTimeOfDay } from '../utils/ritualUtils';
import { db } from './config';

export interface SnapshotDocument {
  id: string;
  data: Record<string, unknown>;
}

export interface AccountSnapshot {
  rituals: SnapshotDocument[];
  completions: SnapshotDocument[];
  profile: SnapshotDocument[];
}

export interface MigrationJournal {
  sourceUid: string;
  destinationUid?: string;
  stage: 'snapshotted' | 'source-deleted' | 'switched';
  snapshot: AccountSnapshot;
}

const JOURNAL_KEY = 'simplerituals.pendingAccountMigration';
const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

function ritualWindow(data: Record<string, unknown>): TimeOfDay {
  if (WINDOWS.includes(data.timeOfDay as TimeOfDay)) return data.timeOfDay as TimeOfDay;
  return inferTimeOfDay(typeof data.displayTime === 'string' ? data.displayTime : '', 'morning');
}

function mergeRituals(anonymous: SnapshotDocument[], existing: SnapshotDocument[]): {
  documents: SnapshotDocument[]; appended: boolean;
} {
  const existingIds = new Set(existing.map(({ id }) => id));
  const appended = anonymous.filter(({ id }) => !existingIds.has(id));
  const merged = [...existing, ...appended].map((document) => ({
    ...document,
    data: { ...document.data, timeOfDay: ritualWindow(document.data) },
  }));
  const documents = WINDOWS.flatMap((timeOfDay) =>
    merged
      .filter(({ data }) => data.timeOfDay === timeOfDay)
      .map((document, position) => ({
        ...document,
        data: { ...document.data, position },
      })),
  );
  return { documents, appended: appended.length > 0 };
}

function completionKey(document: SnapshotDocument): string {
  const { dateId, timeOfDay } = document.data;
  return typeof dateId === 'string' && typeof timeOfDay === 'string'
    ? `${dateId}_${timeOfDay}`
    : document.id;
}

function completedIds(document: SnapshotDocument): string[] {
  const ids = document.data.completedIds;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
}

function mergeCompletions(anonymous: SnapshotDocument[], existing: SnapshotDocument[]): SnapshotDocument[] {
  const byKey = new Map(existing.map((document) => [completionKey(document), document]));
  for (const document of anonymous) {
    const key = completionKey(document);
    const current = byKey.get(key);
    if (!current) {
      byKey.set(key, document);
      continue;
    }
    const union = [...new Set([...completedIds(current), ...completedIds(document)])];
    byKey.set(key, {
      ...current,
      data: { ...current.data, completedIds: union },
    });
  }
  return [...byKey.values()];
}

export function mergeAccountSnapshots(anonymous: AccountSnapshot, existing: AccountSnapshot): AccountSnapshot {
  const rituals = mergeRituals(anonymous.rituals, existing.rituals);
  const profile = existing.profile.length > 0 ? existing.profile : anonymous.profile;
  return {
    rituals: rituals.documents,
    completions: mergeCompletions(anonymous.completions, existing.completions),
    profile: rituals.appended
      ? (profile.length > 0 ? profile : [{ id: 'data', data: {} }]).map((document) => ({
          ...document,
          data: { ...document.data, activePackId: null },
        }))
      : profile,
  };
}

export async function saveMigrationJournal(journal: MigrationJournal): Promise<void> {
  await AsyncStorage.setItem(JOURNAL_KEY, JSON.stringify(journal));
}

function isMigrationJournal(value: unknown): value is MigrationJournal {
  if (!value || typeof value !== 'object') return false;
  const journal = value as Partial<MigrationJournal>;
  const snapshot = journal.snapshot as Partial<AccountSnapshot> | undefined;
  const isDocument = (document: unknown) => {
    if (!document || typeof document !== 'object') return false;
    const item = document as Partial<SnapshotDocument>;
    return typeof item.id === 'string' && !!item.data && typeof item.data === 'object' && !Array.isArray(item.data);
  };
  const lists = [snapshot?.rituals, snapshot?.completions, snapshot?.profile];
  return typeof journal.sourceUid === 'string'
    && (journal.destinationUid === undefined || typeof journal.destinationUid === 'string')
    && ['snapshotted', 'source-deleted', 'switched'].includes(journal.stage ?? '')
    && lists.every((documents) => Array.isArray(documents) && documents.every(isDocument));
}

export async function loadMigrationJournal(): Promise<MigrationJournal | null> {
  const raw = await AsyncStorage.getItem(JOURNAL_KEY);
  if (!raw) return null;
  try {
    const journal: unknown = JSON.parse(raw);
    if (isMigrationJournal(journal)) return journal;
  } catch {
    // Invalid journals are discarded below so startup can recover.
  }
  await clearMigrationJournal();
  return null;
}

export async function clearMigrationJournal(): Promise<void> {
  await AsyncStorage.removeItem(JOURNAL_KEY);
}

// Server reads only. Under React Native, Firestore keeps an in-memory cache with
// eager GC, and offline getDocs resolves from it, usually empty, instead of
// rejecting. A snapshot, merge or verify built on that would journal, delete or
// confirm a library that is not there (SIM-218 review).
async function readDocuments(uid: string, name: string): Promise<SnapshotDocument[]> {
  const snapshot = await getDocsFromServer(collection(db, 'users', uid, name));
  return snapshot.docs.map((document) => ({
    id: document.id,
    data: document.data() as Record<string, unknown>,
  }));
}

export async function readAccountSnapshot(uid: string): Promise<AccountSnapshot> {
  const [rituals, completions, profile] = await Promise.all([
    readDocuments(uid, 'rituals'),
    readDocuments(uid, 'completions'),
    readDocuments(uid, 'profile'),
  ]);
  const windowIndex = (value: unknown) => WINDOWS.indexOf(value as TimeOfDay);
  rituals.sort((a, b) =>
    windowIndex(a.data.timeOfDay) - windowIndex(b.data.timeOfDay)
      || Number(a.data.position ?? 0) - Number(b.data.position ?? 0)
      || a.id.localeCompare(b.id),
  );
  completions.sort((a, b) => a.id.localeCompare(b.id));
  profile.sort((a, b) => a.id.localeCompare(b.id));
  return { rituals, completions, profile };
}

/**
 * Profile fields the security rules reserve for the Admin SDK — see
 * `serverOnlyProfileFields()` in backend/firebase/firestore.rules. A create
 * carrying any of them is refused outright, and an update that changes one is
 * refused too, because they gate billing and notification scheduling.
 *
 * Migration runs on the client SDK, so a profile snapshot has to shed them
 * before it is written anywhere. An anonymous user who had bought Pro carried
 * `subscriptionStatus` in their snapshot; writing it to a destination with no
 * profile yet was a create, the rules rejected it, and the migration failed
 * *after* the source account had already been deleted. Entitlement is resolved
 * from RevenueCat against the signed-in uid, so nothing of value is dropped.
 */
const SERVER_MANAGED_PROFILE_FIELDS = [
  'subscriptionStatus',
  'trialEntriesUsed',
  'subscriptionUpdatedAt',
  'subscriptionExpiresAt',
  'lastForecastNotified',
];

function clientWritableProfile(document: SnapshotDocument): SnapshotDocument {
  const entries = Object.entries(document.data)
    .filter(([key]) => !SERVER_MANAGED_PROFILE_FIELDS.includes(key));
  if (entries.length === Object.keys(document.data).length) return document;
  return { ...document, data: Object.fromEntries(entries) };
}

export async function writeAccountSnapshot(uid: string, snapshot: AccountSnapshot): Promise<void> {
  const writes = (name: string, documents: SnapshotDocument[], includeUid: boolean, merge = false) =>
    documents.map((document) => {
      const reference = doc(db, 'users', uid, name, document.id);
      const data = includeUid ? { ...document.data, uid } : document.data;
      return merge ? setDoc(reference, data, { merge: true }) : setDoc(reference, data);
    });
  await Promise.all([
    ...writes('rituals', snapshot.rituals, true),
    ...writes('completions', snapshot.completions, true),
    ...writes('profile', snapshot.profile.map(clientWritableProfile), false, true),
  ]);
}

function normalized(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalized);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, child]) => [key, normalized(child)]),
    );
  }
  return value;
}

function containsDocuments(actual: SnapshotDocument[], expected: SnapshotDocument[], uid?: string): boolean {
  const byId = new Map(actual.map(({ id, data }) => [id, data]));
  return expected.every(({ id, data }) =>
    JSON.stringify(normalized(byId.get(id))) === JSON.stringify(normalized(uid ? { ...data, uid } : data)),
  );
}

/**
 * Field-level containment, for the merged profile write. Whole-document equality
 * is the wrong check once that write merges: the live profile keeps fields the
 * write never sent — the Admin-managed ones, and any client-writable field the
 * destination account already had that our snapshot has no opinion on. Both are
 * exactly what `{ merge: true }` was added to preserve, so failing verification
 * over them would fail a migration that did the right thing. Every value we DID
 * write still has to be there.
 */
function containsFields(actual: SnapshotDocument[], expected: SnapshotDocument[]): boolean {
  const byId = new Map(actual.map(({ id, data }) => [id, data]));
  return expected.every(({ id, data }) => {
    const found = byId.get(id);
    return !!found && Object.entries(data).every(([key, value]) =>
      JSON.stringify(normalized(found[key])) === JSON.stringify(normalized(value)));
  });
}

export async function verifyAccountSnapshot(uid: string, expected: AccountSnapshot): Promise<boolean> {
  const actual = await readAccountSnapshot(uid);
  return containsDocuments(actual.rituals, expected.rituals, uid)
    && containsDocuments(actual.completions, expected.completions, uid)
    // Expected sheds the server-managed fields: the write never sent them, and
    // whatever the Admin SDK has since put on the destination profile is not
    // ours to check. The write merges, so the rest of the live document is not
    // ours either — only the fields we wrote are.
    && containsFields(actual.profile, expected.profile.map(clientWritableProfile));
}
