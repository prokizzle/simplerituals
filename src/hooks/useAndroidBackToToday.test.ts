import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

// Capture the handler registered with BackHandler so we can drive it directly.
let handler: (() => boolean) | null = null;
const remove = vi.fn();
vi.mock('react-native', () => ({
  BackHandler: {
    addEventListener: (_event: string, h: () => boolean) => {
      handler = h;
      return { remove };
    },
  },
}));

import { useAndroidBackToToday } from './useAndroidBackToToday';

describe('useAndroidBackToToday', () => {
  beforeEach(() => {
    handler = null;
    remove.mockClear();
  });

  it('returns to Today and marks back handled when not on Today', () => {
    const goToday = vi.fn();
    renderHook(() => useAndroidBackToToday(false, goToday));
    expect(handler).toBeTypeOf('function');
    expect(handler!()).toBe(true);
    expect(goToday).toHaveBeenCalledOnce();
  });

  it('does not intercept on Today (default back behavior)', () => {
    const goToday = vi.fn();
    renderHook(() => useAndroidBackToToday(true, goToday));
    expect(handler!()).toBe(false);
    expect(goToday).not.toHaveBeenCalled();
  });

  it('removes the listener on unmount', () => {
    const { unmount } = renderHook(() => useAndroidBackToToday(false, vi.fn()));
    unmount();
    expect(remove).toHaveBeenCalledOnce();
  });
});
