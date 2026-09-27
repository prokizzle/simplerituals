import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let reduceMotionHandler: ((enabled: boolean) => void) | null = null;
const mocks = vi.hoisted(() => ({
  remove: vi.fn(),
  isReduceMotionEnabled: vi.fn(async () => false),
}));

vi.mock('react-native', () => ({
  AccessibilityInfo: {
    addEventListener: (_event: string, handler: (enabled: boolean) => void) => {
      reduceMotionHandler = handler;
      return { remove: mocks.remove };
    },
    isReduceMotionEnabled: mocks.isReduceMotionEnabled,
  },
}));

import { getModalAnimationType, useReducedMotion } from './useReducedMotion';

describe('useReducedMotion', () => {
  beforeEach(() => {
    reduceMotionHandler = null;
    mocks.remove.mockReset();
    mocks.isReduceMotionEnabled.mockReset();
    mocks.isReduceMotionEnabled.mockResolvedValue(false);
  });

  it('reads the current reduce-motion preference on mount', async () => {
    const { result } = renderHook(() => useReducedMotion());

    await waitFor(() => expect(result.current).toBe(false));
    expect(mocks.isReduceMotionEnabled).toHaveBeenCalledOnce();
  });

  it('shares one OS read and listener across hooks', async () => {
    const { result, unmount } = renderHook(() => [useReducedMotion(), useReducedMotion()]);

    await waitFor(() => expect(result.current).toEqual([false, false]));
    expect(mocks.isReduceMotionEnabled).toHaveBeenCalledOnce();

    act(() => reduceMotionHandler?.(true));
    expect(result.current).toEqual([true, true]);

    unmount();
    expect(mocks.remove).toHaveBeenCalledOnce();
  });

  it('updates when the OS reduce-motion setting changes', async () => {
    const { result } = renderHook(() => useReducedMotion());
    await waitFor(() => expect(result.current).toBe(false));

    expect(reduceMotionHandler).toBeTypeOf('function');
    act(() => reduceMotionHandler?.(true));

    expect(result.current).toBe(true);
  });

  it('does not let the initial read overwrite a newer reduce-motion event', async () => {
    let resolveInitial!: (enabled: boolean) => void;
    mocks.isReduceMotionEnabled.mockReturnValueOnce(new Promise((resolve) => {
      resolveInitial = resolve;
    }));

    const { result } = renderHook(() => useReducedMotion());

    expect(reduceMotionHandler).toBeTypeOf('function');
    act(() => reduceMotionHandler?.(true));
    expect(result.current).toBe(true);

    await act(async () => {
      resolveInitial(false);
      await Promise.resolve();
    });

    expect(result.current).toBe(true);
  });

  it('removes the listener on unmount', () => {
    const { unmount } = renderHook(() => useReducedMotion());

    unmount();

    expect(mocks.remove).toHaveBeenCalledOnce();
  });

  it('switches sheet-style modals to no animation when reduced motion is on', () => {
    expect(getModalAnimationType(true)).toBe('none');
    expect(getModalAnimationType(false)).toBe('slide');
  });
});
