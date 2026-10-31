import { useAndroidBack } from './useAndroidBack';

/**
 * Android hardware-back handling for the local-state tab shell. There is no
 * navigation stack (FeedScreen switches screens via useState), so without this
 * the hardware back button exits the app from Settings instead of returning to
 * Today. When not on Today, back goes to Today and is marked handled; on Today
 * it falls through to the default (app may background/exit). No-op on iOS,
 * which has no hardware back button.
 */
export function useAndroidBackToToday(isToday: boolean, goToday: () => void): void {
  useAndroidBack(!isToday, goToday);
}
