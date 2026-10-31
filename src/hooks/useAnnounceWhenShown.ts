import { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Speaks `message` when it first becomes non-null, and again whenever it changes. A status that
 * appears has to be heard on both platforms: `accessibilityLiveRegion` is Android-only, so an iOS
 * VoiceOver user never heard the failed-save banner or the startup error. Pass `null` while there
 * is nothing to say; a re-render with the same message stays silent.
 */
export function useAnnounceWhenShown(message: string | null): void {
  useEffect(() => {
    if (message !== null) AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
}
