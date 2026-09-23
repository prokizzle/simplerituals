import { describe, it, expect, vi, beforeEach } from 'vitest';

const { fbCompletion, sbCompletion, fbRitual, sbRitual, fbOrder, sbOrder, fbDelete, sbDelete } =
  vi.hoisted(() => ({
    fbCompletion: vi.fn(),
    sbCompletion: vi.fn(),
    fbRitual: vi.fn(),
    sbRitual: vi.fn(),
    fbOrder: vi.fn(),
    sbOrder: vi.fn(),
    fbDelete: vi.fn(),
    sbDelete: vi.fn(),
  }));
vi.mock('../firebase/writes', () => ({
  writeCompletionFirebase: fbCompletion,
  writeRitualFirebase: fbRitual,
  writeRitualOrderFirebase: fbOrder,
  deleteRitualFirebase: fbDelete,
}));
vi.mock('../supabase/writes', () => ({
  writeCompletionSupabase: sbCompletion,
  writeRitualSupabase: sbRitual,
  writeRitualOrderSupabase: sbOrder,
  deleteRitualSupabase: sbDelete,
}));

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  fbCompletion.mockReset();
  sbCompletion.mockReset();
  fbRitual.mockReset();
  sbRitual.mockReset();
  fbOrder.mockReset();
  sbOrder.mockReset();
  fbDelete.mockReset();
  sbDelete.mockReset();
});

const ritual = { id: 'x1', n: 'A', sub: '', t: '', tier: 'must' as const, done: false };

describe('writeCompletion facade', () => {
  it('uses Firebase when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { writeCompletion } = await import('./writes');
    await writeCompletion('u', '2026-06-22', 'morning', ['x1']);
    expect(fbCompletion).toHaveBeenCalledWith('u', '2026-06-22', 'morning', ['x1']);
    expect(sbCompletion).not.toHaveBeenCalled();
  });

  it('uses Supabase when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const { writeCompletion } = await import('./writes');
    await writeCompletion('u', '2026-06-22', 'evening', []);
    expect(sbCompletion).toHaveBeenCalledWith('u', '2026-06-22', 'evening', []);
    expect(fbCompletion).not.toHaveBeenCalled();
  });
});

describe('writeRitual facade', () => {
  it('uses Firebase when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { writeRitual } = await import('./writes');
    await writeRitual(ritual, 'morning', 3, 'u');
    expect(fbRitual).toHaveBeenCalledWith(ritual, 'morning', 3, 'u');
    expect(sbRitual).not.toHaveBeenCalled();
  });

  it('uses Supabase when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const { writeRitual } = await import('./writes');
    await writeRitual(ritual, 'morning', 3, 'u');
    expect(sbRitual).toHaveBeenCalledWith(ritual, 'morning', 3, 'u');
    expect(fbRitual).not.toHaveBeenCalled();
  });
});

describe('deleteRitual facade', () => {
  it('uses Firebase when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { deleteRitual } = await import('./writes');
    await deleteRitual('u', 'x1');
    expect(fbDelete).toHaveBeenCalledWith('u', 'x1');
    expect(sbDelete).not.toHaveBeenCalled();
  });

  it('uses Supabase when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const { deleteRitual } = await import('./writes');
    await deleteRitual('u', 'x1');
    expect(sbDelete).toHaveBeenCalledWith('u', 'x1');
    expect(fbDelete).not.toHaveBeenCalled();
  });
});

describe('writeRitualOrder facade', () => {
  const ordered = [ritual, { ...ritual, id: 'x2' }];

  it('uses the Firebase batch when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { writeRitualOrder } = await import('./writes');
    await writeRitualOrder(ordered, 'morning', 'u');
    expect(fbOrder).toHaveBeenCalledWith(ordered, 'morning', 'u');
    expect(sbOrder).not.toHaveBeenCalled();
  });

  // The contract both sides owe the store: the reorder lands whole or not at
  // all. The Supabase side used to fan out one writeRitualSupabase per ritual,
  // so a single failure left the remote half-reordered while the store rolled
  // the local order back.
  it('uses the single bulk Supabase upsert when the flag is on, never per-ritual writes', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const { writeRitualOrder } = await import('./writes');
    await writeRitualOrder(ordered, 'morning', 'u');
    expect(sbOrder).toHaveBeenCalledWith(ordered, 'morning', 'u');
    expect(sbRitual).not.toHaveBeenCalled();
    expect(fbOrder).not.toHaveBeenCalled();
  });

  it('propagates a bulk-upsert failure so the store can roll back', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    sbOrder.mockRejectedValue(new Error('boom'));
    const { writeRitualOrder } = await import('./writes');
    await expect(writeRitualOrder(ordered, 'morning', 'u')).rejects.toThrow('boom');
  });
});
