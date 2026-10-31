import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  announce: vi.fn(),
}));

vi.mock('react-native', () => ({
  AccessibilityInfo: {
    announceForAccessibility: mocks.announce,
  },
}));

import { useAnnounceWhenShown } from './useAnnounceWhenShown';

describe('useAnnounceWhenShown', () => {
  beforeEach(() => {
    mocks.announce.mockReset();
  });

  it('speaks the message once when it mounts with one', () => {
    renderHook(() => useAnnounceWhenShown('Couldn’t load your rituals'));

    expect(mocks.announce).toHaveBeenCalledExactlyOnceWith('Couldn’t load your rituals');
  });

  it('stays silent while there is nothing to say', () => {
    renderHook(() => useAnnounceWhenShown(null));

    expect(mocks.announce).not.toHaveBeenCalled();
  });

  it('speaks when a message appears, and again when it changes, but not on an unrelated render', () => {
    const { rerender } = renderHook(({ message }) => useAnnounceWhenShown(message), {
      initialProps: { message: null as string | null },
    });
    expect(mocks.announce).not.toHaveBeenCalled();

    rerender({ message: 'Couldn’t save your morning check-in' });
    expect(mocks.announce).toHaveBeenCalledExactlyOnceWith('Couldn’t save your morning check-in');

    rerender({ message: 'Couldn’t save your morning check-in' });
    expect(mocks.announce).toHaveBeenCalledOnce();

    rerender({ message: 'Couldn’t save your evening check-in' });
    expect(mocks.announce).toHaveBeenCalledTimes(2);
    expect(mocks.announce).toHaveBeenLastCalledWith('Couldn’t save your evening check-in');
  });
});
