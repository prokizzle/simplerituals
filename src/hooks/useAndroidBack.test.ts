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

import { useAndroidBack } from './useAndroidBack';

describe('useAndroidBack', () => {
  beforeEach(() => {
    handler = null;
    remove.mockClear();
  });

  it('runs onBack and marks the press handled while intercepting', () => {
    const onBack = vi.fn();
    renderHook(() => useAndroidBack(true, onBack));
    expect(handler).toBeTypeOf('function');
    expect(handler!()).toBe(true);
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('lets the press fall through to the system when not intercepting', () => {
    const onBack = vi.fn();
    renderHook(() => useAndroidBack(false, onBack));
    expect(handler!()).toBe(false);
    expect(onBack).not.toHaveBeenCalled();
  });

  it('removes the listener on unmount', () => {
    const { unmount } = renderHook(() => useAndroidBack(true, vi.fn()));
    unmount();
    expect(remove).toHaveBeenCalledOnce();
  });
});
