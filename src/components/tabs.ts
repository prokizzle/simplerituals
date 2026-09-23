import type { ComponentProps } from 'react';
import type { Feather } from '@expo/vector-icons';

export type TabId = 'today' | 'stats' | 'packs' | 'you';

export interface TabDef {
  id: TabId;
  label: string;
  /** Feather glyph name. Type-only import keeps this module runtime-pure. */
  icon: ComponentProps<typeof Feather>['name'];
}

// The bottom tab list, filtered by feature flags. Today and You are always
// present; Stats and Packs appear only when their flag is enabled. Pure (no
// react-native imports) so the filtering is unit-testable without rendering,
// and so TabId has a single home shared by TabBar + FeedScreen.
export function buildTabs(opts: { packs: boolean; stats: boolean }): TabDef[] {
  // Each conditional branch is annotated `TabDef[]` rather than left to inference:
  // a bare object literal inside a spread widens `icon` to `string`, which loses the
  // glyph-name check that makes a typo a compile error instead of a blank tab.
  const stats: TabDef[] = opts.stats ? [{ id: 'stats', label: 'Stats', icon: 'bar-chart-2' }] : [];
  const packs: TabDef[] = opts.packs ? [{ id: 'packs', label: 'Packs', icon: 'book-open' }] : [];
  return [
    { id: 'today', label: 'Today', icon: 'sun' },
    ...stats,
    ...packs,
    { id: 'you', label: 'You', icon: 'settings' },
  ];
}
