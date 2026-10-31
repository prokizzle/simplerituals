import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  setAccessibilityFocus: vi.fn(),
  findNodeHandle: vi.fn(),
  platform: { OS: 'ios' as string },
}));

vi.mock('react-native', () => ({
  AccessibilityInfo: {
    setAccessibilityFocus: mocks.setAccessibilityFocus,
  },
  Platform: mocks.platform,
  findNodeHandle: mocks.findNodeHandle,
}));

import { FOCUS_DELAY_MS, focusAccessibilityLater } from './accessibilityFocus';

describe('focusAccessibilityLater', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.setAccessibilityFocus.mockReset();
    mocks.findNodeHandle.mockReset();
    mocks.findNodeHandle.mockImplementation((view: unknown) => (view ? 42 : null));
    mocks.platform.OS = 'ios';
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('moves screen-reader focus to the view once the transition has settled', () => {
    const view = { kind: 'hero' };
    focusAccessibilityLater({ current: view as never });

    vi.advanceTimersByTime(FOCUS_DELAY_MS - 1);
    expect(mocks.setAccessibilityFocus).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(mocks.findNodeHandle).toHaveBeenCalledWith(view);
    expect(mocks.setAccessibilityFocus).toHaveBeenCalledExactlyOnceWith(42);
  });

  it('skips a view that has unmounted by then', () => {
    const ref = { current: { kind: 'hero' } as never };
    focusAccessibilityLater(ref);
    ref.current = null as never;

    vi.runAllTimers();
    expect(mocks.setAccessibilityFocus).not.toHaveBeenCalled();
  });

  // react-native-web's findNodeHandle throws rather than returning null.
  it('never reaches findNodeHandle on web, and still hands back a cancel', () => {
    mocks.platform.OS = 'web';
    const cancel = focusAccessibilityLater({ current: { kind: 'hero' } as never });

    vi.runAllTimers();
    expect(mocks.findNodeHandle).not.toHaveBeenCalled();
    expect(mocks.setAccessibilityFocus).not.toHaveBeenCalled();
    expect(() => cancel()).not.toThrow();
  });

  it('does nothing once cancelled', () => {
    const cancel = focusAccessibilityLater({ current: { kind: 'hero' } as never });
    cancel();

    vi.runAllTimers();
    expect(mocks.findNodeHandle).not.toHaveBeenCalled();
    expect(mocks.setAccessibilityFocus).not.toHaveBeenCalled();
  });
});
