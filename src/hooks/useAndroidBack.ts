import { useEffect } from 'react';
import { BackHandler } from 'react-native';

/**
 * Android hardware/gesture Back for the local-state shell. There is no navigation
 * stack (screens and onboarding steps switch via useState), so without a listener
 * the system Back leaves the app from anywhere but its first screen.
 *
 * While `intercept` is true the press runs `onBack` and is marked handled; otherwise
 * it falls through to the default (the app may background/exit). No-op on iOS, which
 * has no hardware back button. A visible `Modal` takes Back first (`onRequestClose`),
 * so a sheet open over the caller is never skipped past.
 */
export function useAndroidBack(intercept: boolean, onBack: () => void): void {
  useEffect(() => {
    const handle = () => {
      if (intercept) {
        onBack();
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', handle);
    return () => sub.remove();
  }, [intercept, onBack]);
}
