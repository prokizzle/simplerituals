import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { StyleSheet } from 'react-native';
import type { AppleAuthenticationButtonProps } from 'expo-apple-authentication';
import { SignInSheet } from './SignInSheet';
import { Radius } from '../design-tokens/spacing';

// expo-apple-authentication's button is a native view (requireNativeViewManager) that
// cannot evaluate under jsdom. The stub records the props the sheet hands it and
// renders a labelled button so the press path can be driven; the enums carry the
// package's real values so the type/style assertions mean something.
const appleButton = vi.hoisted(() => ({ lastProps: null as AppleAuthenticationButtonProps | null }));
vi.mock('expo-apple-authentication', async () => {
  const React = await import('react');
  return {
    AppleAuthenticationButtonType: { SIGN_IN: 0, CONTINUE: 1, SIGN_UP: 2 },
    AppleAuthenticationButtonStyle: { WHITE: 0, WHITE_OUTLINE: 1, BLACK: 2 },
    AppleAuthenticationButton: (props: AppleAuthenticationButtonProps) => {
      appleButton.lastProps = props;
      return React.createElement('button', {
        type: 'button',
        'aria-label': props.accessibilityLabel,
        onClick: props.onPress,
      });
    },
  };
});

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
      expect(screen.queryByRole('button', { name: 'Link your account with Apple' })).toBeNull();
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

/** The Google button's height (GoogleSignInButton `btn`), which the Apple button has to match. */
const GOOGLE_BUTTON_HEIGHT = 52;

describe('SignInSheet Apple button', () => {
  afterEach(() => {
    apple.available = false;
    apple.signIn.mockReset();
    appleButton.lastProps = null;
  });

  // Apple's HIG and App Review expect the system button (or Apple's logo asset). A
  // hand-built Touchable with the U+F8FF private-use glyph drawn in DM Sans is neither.
  it("renders Apple's own Continue button in black, with the house corner radius", async () => {
    await renderWithApple();
    const props = appleButton.lastProps;
    expect(props).not.toBeNull();
    expect(props?.buttonType).toBe(1); // AppleAuthenticationButtonType.CONTINUE
    expect(props?.buttonStyle).toBe(2); // AppleAuthenticationButtonStyle.BLACK
    expect(props?.cornerRadius).toBe(Radius.sm);
  });

  it('sits at the same height as the Google button', async () => {
    await renderWithApple();
    const style = StyleSheet.flatten(appleButton.lastProps?.style) as { height?: number };
    expect(style.height).toBe(GOOGLE_BUTTON_HEIGHT);
  });

  it('draws no title of its own: the glyph and the hand-set copy are gone', async () => {
    await renderWithApple();
    expect(screen.queryByText(/Continue with Apple/)).toBeNull();
    expect(document.body.textContent).not.toContain('');
  });

  it('ignores a tap while a sign-in is already in flight', async () => {
    apple.signIn.mockReturnValue(new Promise(() => {}));
    const btn = await renderWithApple();
    fireEvent.click(btn);
    await waitFor(() => expect(appleButton.lastProps?.accessibilityState?.busy).toBe(true));
    fireEvent.click(btn);
    expect(apple.signIn).toHaveBeenCalledOnce();
  });
});

describe('SignInSheet accessibility', () => {
  afterEach(() => {
    apple.available = false;
    apple.signIn.mockReset();
    appleButton.lastProps = null;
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

  // The native button draws its own title, so the label and state travel as View
  // accessibility props (decision 018) rather than through the Touchable primitive.
  it('names the Apple button after what linking achieves, and starts idle', async () => {
    await renderWithApple();
    const props = appleButton.lastProps;
    expect(props?.accessibilityRole).toBe('button');
    expect(props?.accessibilityLabel).toBe(APPLE);
    expect(props?.accessibilityState).toEqual({ disabled: false, busy: false });
    expect(props?.['aria-busy']).toBe(false);
    expect(props?.['aria-disabled']).toBe(false);
  });

  it('announces the Apple button as busy and disabled once sign-in is in flight', async () => {
    // A promise that never settles holds the sheet in its in-flight state, which
    // is exactly the window where a tap is silently ignored.
    apple.signIn.mockReturnValue(new Promise(() => {}));
    const btn = await renderWithApple();
    fireEvent.click(btn);
    await waitFor(() => expect(appleButton.lastProps?.accessibilityState?.busy).toBe(true));
    expect(appleButton.lastProps?.accessibilityState?.disabled).toBe(true);
    expect(appleButton.lastProps?.['aria-busy']).toBe(true);
    expect(appleButton.lastProps?.['aria-disabled']).toBe(true);
    // Still reachable by the same name while inert.
    expect(screen.getByLabelText(APPLE)).toBe(btn);
  });
});
