import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const run = vi.fn();
const reloadForUpdate = vi.fn();

// Capture the AppState handler so a foreground can be driven deterministically,
// rather than depending on jsdom to emulate app lifecycle events.
let appStateListener: ((state: string) => void) | null = null;
vi.mock('react-native', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-native')>();
  return {
    ...actual,
    AppState: {
      ...actual.AppState,
      addEventListener: (_event: string, handler: (state: string) => void) => {
        appStateListener = handler;
        return { remove: () => { appStateListener = null; } };
      },
    },
  };
});

vi.mock('../updates/otaUpdates', () => ({
  createUpdateCheckRunner: () => ({ run }),
  reloadForUpdate: (...args: unknown[]) => reloadForUpdate(...args),
}));

const { useOTAUpdates } = await import('./useOTAUpdates');

describe('useOTAUpdates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    appStateListener = null;
    run.mockResolvedValue('no-update');
    reloadForUpdate.mockResolvedValue(true);
  });

  it('stays quiet when there is nothing to apply', async () => {
    const { result } = renderHook(() => useOTAUpdates());
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(result.current.updateReady).toBe(false);
  });

  it('offers the update once one has downloaded', async () => {
    run.mockResolvedValue('fetched');
    const { result } = renderHook(() => useOTAUpdates());
    await waitFor(() => expect(result.current.updateReady).toBe(true));
  });

  it('hides the offer when dismissed', async () => {
    run.mockResolvedValue('fetched');
    const { result } = renderHook(() => useOTAUpdates());
    await waitFor(() => expect(result.current.updateReady).toBe(true));

    act(() => result.current.dismiss());
    expect(result.current.updateReady).toBe(false);
  });

  it('offers a LATER update even after an earlier one was dismissed', async () => {
    // Without clearing the dismissal, one dismissal would suppress every update
    // for the rest of the session — and this app can stay resident for days.
    run.mockResolvedValue('fetched');
    const { result } = renderHook(() => useOTAUpdates());
    await waitFor(() => expect(result.current.updateReady).toBe(true));

    act(() => result.current.dismiss());
    expect(result.current.updateReady).toBe(false);

    // Drive a real foreground check through the captured AppState listener,
    // which is how a second bundle actually arrives.
    expect(appStateListener).not.toBeNull();
    await act(async () => {
      appStateListener?.('active');
      await Promise.resolve();
    });

    await waitFor(() => expect(result.current.updateReady).toBe(true));
  });

  it('leaves the offer up when the reload fails', async () => {
    run.mockResolvedValue('fetched');
    reloadForUpdate.mockResolvedValue(false);
    const { result } = renderHook(() => useOTAUpdates());
    await waitFor(() => expect(result.current.updateReady).toBe(true));

    await act(async () => { result.current.reloadNow(); });
    await waitFor(() => expect(result.current.updateReady).toBe(true));
  });
});
