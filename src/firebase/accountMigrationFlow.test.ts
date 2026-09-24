import { describe, it, expect, beforeEach, vi } from 'vitest';

const m = vi.hoisted(() => ({
  loadJournal: vi.fn(),
  saveJournal: vi.fn(),
  clearJournal: vi.fn(),
  readSnapshot: vi.fn(),
  writeSnapshot: vi.fn(),
  verifySnapshot: vi.fn(),
  revenueCatLogIn: vi.fn(),
}));

vi.mock('./accountMigration', () => ({
  loadMigrationJournal: m.loadJournal,
  saveMigrationJournal: m.saveJournal,
  clearMigrationJournal: m.clearJournal,
  readAccountSnapshot: m.readSnapshot,
  writeAccountSnapshot: m.writeSnapshot,
  verifyAccountSnapshot: m.verifySnapshot,
  // The real merge has its own tests; here it only has to be recognisable.
  mergeAccountSnapshots: (anonymous: { rituals: unknown[] }, existing: { rituals: unknown[] }) =>
    ({ ...existing, rituals: [...existing.rituals, ...anonymous.rituals] }),
}));
vi.mock('../revenuecat/config', () => ({ isRevenueCatConfigured: true }));
vi.mock('react-native-purchases', () => ({ default: { logIn: m.revenueCatLogIn } }));

import { resumePendingAccountMigration } from './accountMigrationFlow';

const ANONYMOUS = { rituals: [{ id: 'anon', data: {} }], completions: [], profile: [] };
const EXISTING = { rituals: [{ id: 'existing', data: {} }], completions: [], profile: [] };
const MERGED = { ...EXISTING, rituals: [...EXISTING.rituals, ...ANONYMOUS.rituals] };

// The journal switchToExistingAccount writes: the destination is named from the
// first stage, before anything is deleted.
const journal = (stage: string, destinationUid: string | undefined = 'existing-uid') =>
  ({ sourceUid: 'anon-uid', destinationUid, stage, snapshot: ANONYMOUS });

beforeEach(() => {
  Object.values(m).forEach((mock) => mock.mockReset().mockResolvedValue(undefined));
  m.loadJournal.mockResolvedValue(null);
  m.readSnapshot.mockResolvedValue(EXISTING);
  m.verifySnapshot.mockResolvedValue(true);
});

describe('resumePendingAccountMigration', () => {
  it('does nothing when no switch is pending', async () => {
    await resumePendingAccountMigration('anon-uid');
    expect(m.writeSnapshot).not.toHaveBeenCalled();
    expect(m.clearJournal).not.toHaveBeenCalled();
  });

  // Killed after the source delete but before the session moved: the app is
  // still the anonymous source, so the library goes back where it came from.
  it.each(['snapshotted', 'source-deleted'])(
    'restores the library when the app starts again as the source (%s)',
    async (stage) => {
      m.loadJournal.mockResolvedValue(journal(stage));
      await resumePendingAccountMigration('anon-uid');
      expect(m.writeSnapshot).toHaveBeenCalledWith('anon-uid', ANONYMOUS);
      expect(m.verifySnapshot).toHaveBeenCalledWith('anon-uid', ANONYMOUS);
      expect(m.clearJournal).toHaveBeenCalledOnce();
      expect(m.writeSnapshot).not.toHaveBeenCalledWith('existing-uid', expect.anything());
      expect(m.revenueCatLogIn).not.toHaveBeenCalled();
    },
  );

  it('keeps the journal when the restored library cannot be verified', async () => {
    m.loadJournal.mockResolvedValue(journal('source-deleted'));
    m.verifySnapshot.mockResolvedValue(false);
    await expect(resumePendingAccountMigration('anon-uid'))
      .rejects.toThrow('Could not restore rituals after account switch failed');
    expect(m.clearJournal).not.toHaveBeenCalled();
  });

  // Killed after the session moved but before the switched stage was saved:
  // the app starts as the destination the journal already names.
  it.each(['source-deleted', 'switched'])(
    'finishes the merge when the app starts as the destination (%s)',
    async (stage) => {
      m.loadJournal.mockResolvedValue(journal(stage));
      await resumePendingAccountMigration('existing-uid');
      expect(m.saveJournal).toHaveBeenCalledWith(
        { sourceUid: 'anon-uid', destinationUid: 'existing-uid', stage: 'switched', snapshot: ANONYMOUS },
      );
      expect(m.readSnapshot).toHaveBeenCalledWith('existing-uid');
      expect(m.writeSnapshot).toHaveBeenCalledWith('existing-uid', MERGED);
      expect(m.verifySnapshot).toHaveBeenCalledWith('existing-uid', MERGED);
      expect(m.revenueCatLogIn).toHaveBeenCalledWith('existing-uid');
      expect(m.revenueCatLogIn.mock.invocationCallOrder[0])
        .toBeLessThan(m.clearJournal.mock.invocationCallOrder[0]);
    },
  );

  it('keeps the journal when the merged library cannot be verified', async () => {
    m.loadJournal.mockResolvedValue(journal('switched'));
    m.verifySnapshot.mockResolvedValue(false);
    await expect(resumePendingAccountMigration('existing-uid'))
      .rejects.toThrow('Could not verify migrated account data');
    expect(m.revenueCatLogIn).not.toHaveBeenCalled();
    expect(m.clearJournal).not.toHaveBeenCalled();
  });

  // Build 24 wrote no destination before its sign-in. Its journals still finish
  // in the account the app starts in, as they always have.
  it('still finishes a build 24 journal that names no destination', async () => {
    m.loadJournal.mockResolvedValue(journal('source-deleted', undefined));
    await resumePendingAccountMigration('existing-uid');
    expect(m.writeSnapshot).toHaveBeenCalledWith('existing-uid', MERGED);
    expect(m.clearJournal).toHaveBeenCalledOnce();
  });

  it.each([
    ['a switch the journal names for another destination', journal('switched', 'old-existing')],
    ['a switch that has not yet left its source', journal('snapshotted')],
  ])('leaves %s pending without blocking startup', async (_label, pending) => {
    m.loadJournal.mockResolvedValue(pending);
    await expect(resumePendingAccountMigration('someone-else')).resolves.toBeUndefined();
    expect(m.saveJournal).not.toHaveBeenCalled();
    expect(m.writeSnapshot).not.toHaveBeenCalled();
    expect(m.clearJournal).not.toHaveBeenCalled();
  });
});
