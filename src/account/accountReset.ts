/**
 * The account-reset signal (SIM-246). Account deletion clears storage and the store, but App reads
 * the onboarding flag and mints its anonymous session only once, at mount. This tells App the
 * account is gone so it can start over: onboarding again, with a fresh anonymous sign-in.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

export function onAccountReset(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyAccountReset(): void {
  for (const listener of [...listeners]) listener();
}
