/**
 * Whether a native Apple/Google link is running (SIM-236; port of BecomingOne's, GOO-1009). The
 * launch bind and the refresh after an anonymous bind stand aside while one is: the link is about to
 * upgrade or replace the session, and binds the session it mints itself.
 *
 * A counter rather than a flag, so two overlapping links (a double tap) keep it set until both
 * settle. Its own module so sessionBind/launchBind can read it without importing accountLinking.ts.
 */
let activeSignIns = 0;

export function isSignInActive(): boolean {
  return activeSignIns > 0;
}

/** Runs `signIn`, reporting a sign-in as active until it settles, whether it succeeds or throws. */
export async function trackSignIn<T>(signIn: () => Promise<T>): Promise<T> {
  activeSignIns += 1;
  try {
    return await signIn();
  } finally {
    activeSignIns -= 1;
  }
}
