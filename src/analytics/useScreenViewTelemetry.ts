import { useEffect } from 'react';
import type { TabId } from '../components/tabs';
import { track } from './analytics';
import type { ScreenName } from './analyticsEvents';

/** The screen name a tab reports: Packs is the Library, You is Settings. */
export const TAB_SCREENS: Readonly<Record<TabId, ScreenName>> = {
  today: 'today',
  stats: 'stats',
  packs: 'library',
  you: 'settings',
};

/**
 * `screen_viewed` each time `screen` becomes visible (decision 035): the name is ours, from a fixed
 * list, never a ritual's. A screen that stays open sends nothing more.
 */
export function useScreenViewTelemetry(screen: ScreenName, visible = true): void {
  useEffect(() => {
    if (visible) track('screen_viewed', { screen });
  }, [screen, visible]);
}
