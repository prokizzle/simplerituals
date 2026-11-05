import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const track = vi.hoisted(() => vi.fn());
vi.mock('./analytics', () => ({ track }));

import { TAB_SCREENS, useScreenViewTelemetry } from './useScreenViewTelemetry';
import type { ScreenName } from './analyticsEvents';

describe('screen_viewed (goodparts-1fnw)', () => {
  beforeEach(() => track.mockClear());

  it('reports a sheet each time it opens, and nothing while it stays open or closed', () => {
    const { rerender } = renderHook(({ visible }: { visible: boolean }) => useScreenViewTelemetry('calendar', visible), {
      initialProps: { visible: false },
    });
    expect(track).not.toHaveBeenCalled();
    rerender({ visible: true });
    rerender({ visible: true });
    rerender({ visible: false });
    rerender({ visible: true });
    expect(track.mock.calls).toEqual([
      ['screen_viewed', { screen: 'calendar' }],
      ['screen_viewed', { screen: 'calendar' }],
    ]);
  });

  it('reports a screen on mount and on each change', () => {
    const { rerender } = renderHook(({ screen }: { screen: ScreenName }) => useScreenViewTelemetry(screen), {
      initialProps: { screen: 'today' as ScreenName },
    });
    rerender({ screen: 'library' });
    expect(track.mock.calls).toEqual([
      ['screen_viewed', { screen: 'today' }],
      ['screen_viewed', { screen: 'library' }],
    ]);
  });

  it('names every tab by the screen list', () => {
    expect(TAB_SCREENS).toEqual({ today: 'today', stats: 'stats', packs: 'library', you: 'settings' });
  });
});
