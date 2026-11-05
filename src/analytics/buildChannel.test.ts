import { describe, expect, it, vi } from 'vitest';
import { currentBuildChannel, resolveBuildChannel } from './buildChannel';

const updates = vi.hoisted(() => ({ channel: 'preview' as string | null, throws: false }));
vi.mock('expo-updates', () => ({
  get channel() {
    if (updates.throws) throw new Error('native module missing');
    return updates.channel;
  },
}));

describe('build channel (goodparts-1fnw)', () => {
  it('names a production or preview build by its EAS Update channel', () => {
    expect(resolveBuildChannel('production', false)).toBe('production');
    expect(resolveBuildChannel('preview', false)).toBe('preview');
    expect(resolveBuildChannel('development', false)).toBe('development');
  });

  it('counts a Metro bundle, a missing channel or an unknown one as development', () => {
    expect(resolveBuildChannel('production', true)).toBe('development');
    expect(resolveBuildChannel(null, false)).toBe('development');
    expect(resolveBuildChannel(undefined, false)).toBe('development');
    expect(resolveBuildChannel('staging', false)).toBe('development');
  });

  it('reads the channel from expo-updates, and is development when it cannot', () => {
    expect(currentBuildChannel(false)).toBe('preview');
    expect(currentBuildChannel(true)).toBe('development');
    updates.throws = true;
    expect(currentBuildChannel(false)).toBe('development');
  });
});
