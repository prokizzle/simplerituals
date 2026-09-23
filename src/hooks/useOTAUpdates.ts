import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { createUpdateCheckRunner, reloadForUpdate } from '../updates/otaUpdates';

export interface OTAUpdateState {
  /** True once an update has downloaded and is waiting to be applied. */
  updateReady: boolean;
  /** Apply it now. Only called from an explicit tap. */
  reloadNow: () => void;
  /** Hide the offer for this session; the update still applies on next cold start. */
  dismiss: () => void;
}

/**
 * Checks for an OTA update on mount and whenever the app returns to the
 * foreground, and reports when one is ready to apply.
 *
 * The foreground check is the point. `EXUpdatesCheckOnLaunch` only fires on a
 * cold start, and this app is opened for seconds and backgrounded — iOS can keep
 * it resident for days, so a launch-only check would leave a resident app never
 * seeing an update at all.
 *
 * Nothing reloads on its own. Throttling and fetch policy live in the tested
 * runner; this is AppState wiring plus the ready/dismissed flags.
 */
export function useOTAUpdates(): OTAUpdateState {
  const [updateReady, setUpdateReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const runner = createUpdateCheckRunner();
    let active = true;

    const check = () => {
      runner
        .run()
        .then((result) => {
          // Guard against setting state after unmount — the check is async and
          // a foreground event can land as the tree is going away.
          if (!active || result !== 'fetched') return;
          setUpdateReady(true);
          // Clear a previous dismissal. `fetched` only fires when a genuinely
          // new bundle downloads, so this cannot re-show the banner someone just
          // dismissed — but without it, dismissing once would suppress every
          // later update for the rest of the session.
          setDismissed(false);
        })
        .catch(() => {});
    };

    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const reloadNow = useCallback(() => {
    // If the reload fails the banner stays up rather than silently doing
    // nothing, so the offer is still there to retry.
    void reloadForUpdate().then((ok) => {
      if (!ok) setUpdateReady(true);
    });
  }, []);

  const dismiss = useCallback(() => setDismissed(true), []);

  return { updateReady: updateReady && !dismissed, reloadNow, dismiss };
}
