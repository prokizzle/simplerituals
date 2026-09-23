import { describe, it, expect, vi, beforeEach } from 'vitest';

const { from, signOut } = vi.hoisted(() => ({ from: vi.fn(), signOut: vi.fn() }));
vi.mock('./config', () => ({ supabase: { from, auth: { signOut } } }));

import { deleteAllUserDataSupabase, deleteAccountSupabase } from './dataReset';

// delete().eq() chain resolving to { error }. Each from() call records the table.
const tables: string[] = [];
function builder(error: unknown = null) {
  const eq = vi.fn(function chain() {
    return chained;
  });
  const del = vi.fn(() => chained);
  const chained: Record<string, unknown> = {
    eq,
    then: (res: (v: unknown) => void) => res({ error }),
  };
  return { delete: del, eq, _del: del };
}

beforeEach(() => {
  tables.length = 0;
  from.mockReset();
  signOut.mockReset().mockResolvedValue({ error: null });
});

describe('deleteAllUserDataSupabase', () => {
  it('deletes rows from rituals, completions, and profile scoped to the uid', async () => {
    const made: Record<string, ReturnType<typeof builder>> = {};
    from.mockImplementation((t: string) => {
      tables.push(t);
      const b = builder();
      made[t] = b;
      return b;
    });
    await deleteAllUserDataSupabase('u1');
    expect(tables).toEqual(['rituals', 'completions', 'profile']);
    for (const t of ['rituals', 'completions', 'profile']) {
      expect(made[t].delete).toHaveBeenCalledTimes(1);
      expect(made[t].eq).toHaveBeenCalledWith('user_id', 'u1');
    }
  });

  it('throws when a table delete errors', async () => {
    from.mockImplementation(() => builder({ message: 'boom' }));
    await expect(deleteAllUserDataSupabase('u1')).rejects.toBeTruthy();
  });
});

describe('deleteAccountSupabase', () => {
  it('deletes all data then signs out (cannot delete the auth user from the client)', async () => {
    from.mockImplementation(() => builder());
    await deleteAccountSupabase('u1');
    expect(from).toHaveBeenCalledTimes(3); // three tables
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('does not sign out when data deletion fails', async () => {
    from.mockImplementation(() => builder({ message: 'boom' }));
    await expect(deleteAccountSupabase('u1')).rejects.toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('swallows a sign-out failure once data is already deleted', async () => {
    from.mockImplementation(() => builder());
    signOut.mockRejectedValue(new Error('network'));
    // Data is gone — a sign-out failure must not surface as a delete failure.
    await expect(deleteAccountSupabase('u1')).resolves.toBeUndefined();
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});
