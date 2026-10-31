import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  cancel: vi.fn(),
  focusAccessibilityLater: vi.fn(),
}));

vi.mock('../../utils/accessibilityFocus', () => ({
  focusAccessibilityLater: mocks.focusAccessibilityLater,
}));

import { useHeroFocusOnStepChange } from './useHeroFocusOnStepChange';

describe('useHeroFocusOnStepChange', () => {
  beforeEach(() => {
    mocks.cancel.mockReset();
    mocks.focusAccessibilityLater.mockReset();
    mocks.focusAccessibilityLater.mockReturnValue(mocks.cancel);
  });

  it('leaves focus alone for the step the flow opens on', () => {
    const { result } = renderHook(() => useHeroFocusOnStepChange(0));

    expect(mocks.focusAccessibilityLater).not.toHaveBeenCalled();
    expect(result.current.current).toBeNull();
  });

  it('moves focus to the hero each time the step changes, through the ref it hands out', () => {
    const { result, rerender } = renderHook(({ step }) => useHeroFocusOnStepChange(step), {
      initialProps: { step: 0 },
    });

    rerender({ step: 1 });
    expect(mocks.focusAccessibilityLater).toHaveBeenCalledExactlyOnceWith(result.current);

    rerender({ step: 1 });
    expect(mocks.focusAccessibilityLater).toHaveBeenCalledOnce();

    rerender({ step: 0 });
    expect(mocks.focusAccessibilityLater).toHaveBeenCalledTimes(2);
  });

  it('cancels a pending focus move when the step changes again or the flow unmounts', () => {
    const { rerender, unmount } = renderHook(({ step }) => useHeroFocusOnStepChange(step), {
      initialProps: { step: 0 },
    });

    rerender({ step: 1 });
    expect(mocks.cancel).not.toHaveBeenCalled();

    rerender({ step: 2 });
    expect(mocks.cancel).toHaveBeenCalledOnce();

    unmount();
    expect(mocks.cancel).toHaveBeenCalledTimes(2);
  });
});
