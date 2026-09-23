import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GoogleSignInButton } from './GoogleSignInButton';
import type { ProviderSignIn } from '../auth/useAccountSignIn';

// The OAuth request resolves asynchronously in the real hook; `request` null is
// the "not ready yet" window this button self-disables in.
const auth = vi.hoisted(() => ({ request: {} as object | null, promptAsync: vi.fn() }));
vi.mock('expo-auth-session/providers/google', () => ({
  useIdTokenAuthRequest: () => [auth.request, null, auth.promptAsync],
}));
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: vi.fn() }));
vi.mock('../backend/accountLinking', () => ({ linkGoogle: vi.fn() }));

const providerSignIn = (busy: boolean): ProviderSignIn => ({
  busy,
  begin: vi.fn(),
  onOutcome: vi.fn(),
  onError: vi.fn(),
});

const LABEL = 'Link your account with Google';

describe('GoogleSignInButton accessibility', () => {
  beforeEach(() => {
    auth.request = {};
    auth.promptAsync.mockReturnValue(Promise.resolve());
  });

  it('exposes a button named for what linking achieves, not just the glyph text', () => {
    render(<GoogleSignInButton signIn={providerSignIn(false)} />);
    const btn = screen.getByRole('button', { name: LABEL });
    expect(btn).toBeInTheDocument();
    expect(btn).not.toHaveAttribute('aria-disabled', 'true');
    expect(btn).not.toHaveAttribute('aria-busy', 'true');
  });

  it('announces busy — not merely disabled — while a sign-in is in flight', () => {
    render(<GoogleSignInButton signIn={providerSignIn(true)} />);
    const btn = screen.getByRole('button', { name: LABEL });
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn).toHaveAttribute('aria-disabled', 'true');
  });

  it('announces disabled but NOT busy while the OAuth request is still being built', () => {
    auth.request = null;
    render(<GoogleSignInButton signIn={providerSignIn(false)} />);
    const btn = screen.getByRole('button', { name: LABEL });
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).not.toHaveAttribute('aria-busy', 'true');
  });

  it('keeps the label stable and reachable across both inert states', () => {
    auth.request = null;
    const { unmount } = render(<GoogleSignInButton signIn={providerSignIn(false)} />);
    expect(screen.getByLabelText(LABEL)).toBeInTheDocument();
    unmount();
    auth.request = {};
    render(<GoogleSignInButton signIn={providerSignIn(true)} />);
    expect(screen.getByLabelText(LABEL)).toBeInTheDocument();
  });

  it('still runs the sign-in when enabled', () => {
    const signIn = providerSignIn(false);
    render(<GoogleSignInButton signIn={signIn} />);
    fireEvent.click(screen.getByRole('button', { name: LABEL }));
    expect(signIn.begin).toHaveBeenCalled();
    expect(auth.promptAsync).toHaveBeenCalled();
  });
});
