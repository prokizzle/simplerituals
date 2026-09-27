import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { SignInSheet } from './SignInSheet';

// Mirror expo-auth-session's real behaviour: on iOS the Google provider throws
// synchronously during render when iosClientId is undefined. This is the exact
// launch crash we are guarding against — the hook must NOT run in builds that
// haven't configured Google (env unset → isGoogleConfigured false).
vi.mock('expo-auth-session/providers/google', () => ({
  useIdTokenAuthRequest: (config: { iosClientId?: string }) => {
    if (!config.iosClientId) {
      throw new Error('Client Id property `iosClientId` must be defined to use Google auth on this platform.');
    }
    return [{}, null, vi.fn()];
  },
}));
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: vi.fn() }));
// Keep Apple out of jsdom — its native modules are irrelevant to this regression.
// `available` is mutable so the linking-gate test can make Apple "available"
// while linking is inactive (asserting button-level self-disable).
const apple = vi.hoisted(() => ({ available: false, signIn: vi.fn() }));
vi.mock('../auth/appleSignIn', () => ({
  isAppleSignInAvailable: () => Promise.resolve(apple.available),
  signInWithApple: apple.signIn,
}));

// Backend flags are module-level env constants captured at import. Mock them so
// the gate test can simulate Supabase-on + linking-off without real env.
const flags = vi.hoisted(() => ({ useSupabaseBackend: false, isLinkingEnabled: false }));
vi.mock('../backend/flags', () => ({
  get useSupabaseBackend() {
    return flags.useSupabaseBackend;
  },
}));
vi.mock('../supabase/linkingConfig', () => ({
  get isLinkingEnabled() {
    return flags.isLinkingEnabled;
  },
}));

describe('SignInSheet', () => {
  it('does not crash at render when Google is unconfigured', () => {
    // EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID is unset in the test env, so
    // isGoogleConfigured is false and the Google auth hook must never run.
    expect(() => render(<SignInSheet visible onClose={vi.fn()} />)).not.toThrow();
  });

  it('self-disables the Apple button when Supabase linking is off (button-level gate)', async () => {
    // #6: under the Supabase flag with Manual Linking disabled, the buttons must
    // not render (and error on tap) — they self-disable like the Google gate.
    apple.available = true;
    flags.useSupabaseBackend = true;
    flags.isLinkingEnabled = false;
    try {
      const { queryByText } = render(<SignInSheet visible onClose={vi.fn()} />);
      // Wait for the async Apple-availability effect to settle.
      await waitFor(() => expect(queryByText(/isn’t available/)).toBeTruthy());
      expect(queryByText(/Continue with Apple/)).toBeNull();
    } finally {
      apple.available = false;
      flags.useSupabaseBackend = false;
      flags.isLinkingEnabled = false;
    }
  });
});

const APPLE = 'Link your account with Apple';

/** Renders with Apple available and waits for the async availability effect. */
async function renderWithApple() {
  apple.available = true;
  render(<SignInSheet visible onClose={vi.fn()} />);
  return waitFor(() => screen.getByRole('button', { name: APPLE }));
}

describe('SignInSheet accessibility', () => {
  afterEach(() => {
    apple.available = false;
    apple.signIn.mockReset();
  });

  it('labels the close control rather than leaving the ✕ glyph to speak for itself', () => {
    render(<SignInSheet visible onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('closes the sheet from the labelled close control', () => {
    const onClose = vi.fn();
    render(<SignInSheet visible onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('gives the close control a 44pt touch target', () => {
    render(<SignInSheet visible onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Close' })).toHaveStyle({ width: '44px', height: '44px' });
  });

  it('names the Apple button after what linking achieves, and starts idle', async () => {
    const btn = await renderWithApple();
    expect(btn).not.toHaveAttribute('aria-disabled', 'true');
    expect(btn).not.toHaveAttribute('aria-busy', 'true');
  });

  it('announces the Apple button as busy and disabled once sign-in is in flight', async () => {
    // A promise that never settles holds the sheet in its in-flight state, which
    // is exactly the window where a tap is silently ignored.
    apple.signIn.mockReturnValue(new Promise(() => {}));
    const btn = await renderWithApple();
    fireEvent.click(btn);
    await waitFor(() => expect(btn).toHaveAttribute('aria-busy', 'true'));
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    // Still reachable by the same name while inert.
    expect(screen.getByLabelText(APPLE)).toBe(btn);
  });
});
