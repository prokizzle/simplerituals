import { describe, it, expect } from 'vitest';
import { buildTabs } from './tabs';

const ids = (opts: { packs: boolean; stats: boolean }) => buildTabs(opts).map((t) => t.id);

describe('buildTabs', () => {
  it('shows only today + you when both flags are off (single-page mode)', () => {
    expect(ids({ packs: false, stats: false })).toEqual(['today', 'you']);
  });

  it('inserts stats then packs between today and you when both enabled', () => {
    expect(ids({ packs: true, stats: true })).toEqual(['today', 'stats', 'packs', 'you']);
  });

  it('includes only the enabled middle tab', () => {
    expect(ids({ packs: true, stats: false })).toEqual(['today', 'packs', 'you']);
    expect(ids({ packs: false, stats: true })).toEqual(['today', 'stats', 'you']);
  });
});
