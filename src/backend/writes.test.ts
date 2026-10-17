import { describe, it, expect, vi, beforeEach } from 'vitest';

const { fbCompletion, sbCompletion, fbRitual, sbRitual, fbOrder, sbOrder, fbDelete, sbDelete, fbPositions, sbPositions, fbMerge, sbMerge } =
  vi.hoisted(() => ({
    fbCompletion: vi.fn(),
    sbCompletion: vi.fn(),
    fbRitual: vi.fn(),
    sbRitual: vi.fn(),
    fbOrder: vi.fn(),
    sbOrder: vi.fn(),
    fbDelete: vi.fn(),
    sbDelete: vi.fn(),
    fbPositions: vi.fn(),
    sbPositions: vi.fn(),
    fbMerge: vi.fn(),
    sbMerge: vi.fn(),
  }));
vi.mock('../firebase/writes', () => ({
  writeCompletionFirebase: fbCompletion,
  writeRitualFirebase: fbRitual,
  writeRitualOrderFirebase: fbOrder,
  deleteRitualFirebase: fbDelete,
  writeRitualPositionsFirebase: fbPositions,
  applyCompletionChangeFirebase: fbMerge,
}));
vi.mock('../supabase/writes', () => ({
  writeCompletionSupabase: sbCompletion,
  writeRitualSupabase: sbRitual,
  writeRitualOrderSupabase: sbOrder,
  deleteRitualSupabase: sbDelete,
  writeRitualPositionsSupabase: sbPositions,
  applyCompletionChangeSupabase: sbMerge,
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
  fbPositions.mockReset();
  sbPositions.mockReset();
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

describe('writeRitualPositions facade (SIM-238)', () => {
  it('uses Firebase when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    const { writeRitualPositions } = await import('./writes');
    await writeRitualPositions(['a', 'b'], 'morning', 'u');
    expect(fbPositions).toHaveBeenCalledWith(['a', 'b'], 'morning', 'u');
    expect(sbPositions).not.toHaveBeenCalled();
  });

  it('uses Supabase when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    const { writeRitualPositions } = await import('./writes');
    await writeRitualPositions(['a', 'b'], 'morning', 'u');
    expect(sbPositions).toHaveBeenCalledWith(['a', 'b'], 'morning', 'u');
    expect(fbPositions).not.toHaveBeenCalled();
  });
});

describe('applyCompletionChange facade (SIM-238)', () => {
  const change = { uid: 'u', dayId: 'd', window: 'morning' as const, ritualId: 'a', kind: 'add' as const };

  it('uses Firebase when the flag is off', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    fbMerge.mockReset().mockResolvedValue(undefined);
    sbMerge.mockReset();
    const { applyCompletionChange } = await import('./writes');
    await applyCompletionChange(change);
    expect(fbMerge).toHaveBeenCalledWith(change);
    expect(sbMerge).not.toHaveBeenCalled();
  });

  it('uses Supabase when the flag is on', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    fbMerge.mockReset();
    sbMerge.mockReset().mockResolvedValue(undefined);
    const { applyCompletionChange } = await import('./writes');
    await applyCompletionChange(change);
    expect(sbMerge).toHaveBeenCalledWith(change);
    expect(fbMerge).not.toHaveBeenCalled();
  });
});
