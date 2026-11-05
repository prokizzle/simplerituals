import * as Updates from 'expo-updates';

/**
 * Which kind of build sent an event, so test devices can be filtered out of the funnel. Read from
 * the EAS Update channel each build profile sets in eas.json; never a device or account id.
 */
export type BuildChannel = 'production' | 'preview' | 'development';

export const BUILD_CHANNELS: readonly BuildChannel[] = ['production', 'preview', 'development'];

/**
 * A Metro bundle is always development. Otherwise the channel names itself; anything else (no
 * channel, an unknown one) is counted as development, so a build nobody named never pollutes the
 * production numbers.
 */
export function resolveBuildChannel(channel: string | null | undefined, isDev: boolean): BuildChannel {
  if (isDev) return 'development';
  if (channel === 'production' || channel === 'preview') return channel;
  return 'development';
}

/**
 * `isDev` is a parameter rather than a direct `__DEV__` read for the reason otaUpdates.ts gives:
 * babel inlines that global, which would make the production branch unreachable from a test.
 */
export function currentBuildChannel(isDev: boolean = __DEV__): BuildChannel {
  try {
    return resolveBuildChannel(Updates.channel, isDev);
  } catch {
    return 'development';
  }
}
