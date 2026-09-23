import { useRef, useState } from 'react';

export interface SubmitGuard {
  /** True while a run is in flight — drive `disabled` and `accessibilityState` from this. */
  busy: boolean;
  /** Claims the guard. Returns false when a run is already in flight. */
  begin: () => boolean;
  /** Hands the guard back so the action can be retried. */
  release: () => void;
}

/**
 * A one-at-a-time guard for an action that is not idempotent.
 *
 * The claim lives in a ref rather than the state because two taps in the same
 * frame both read the state captured at render — a state-only check lets the
 * second through. The state exists only so the next render can disable the
 * control.
 */
export function useSubmitGuard(): SubmitGuard {
  const claimed = useRef(false);
  const [busy, setBusy] = useState(false);

  const begin = () => {
    if (claimed.current) return false;
    claimed.current = true;
    setBusy(true);
    return true;
  };

  const release = () => {
    claimed.current = false;
    setBusy(false);
  };

  return { busy, begin, release };
}
