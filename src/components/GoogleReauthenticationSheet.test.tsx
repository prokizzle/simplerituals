import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GoogleReauthenticationSheet } from './GoogleReauthenticationSheet';

const auth = vi.hoisted(() => ({ request: {} as object | null, promptAsync: vi.fn() }));
vi.mock('expo-auth-session/providers/google', () => ({
  useIdTokenAuthRequest: () => [auth.request, null, auth.promptAsync],
}));
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: vi.fn() }));
vi.mock('../backend/accountLinking', () => ({ linkGoogle: vi.fn() }));

const CONFIRM = 'Sign in with Google to confirm account deletion';
const CANCEL = 'Cancel and keep your account';

function renderSheet(onCancel = vi.fn()) {
  render(
    <GoogleReauthenticationSheet onToken={vi.fn()} onCancel={onCancel} onError={vi.fn()} />,
  );
  return onCancel;
}

describe('GoogleReauthenticationSheet accessibility', () => {
  beforeEach(() => {
    auth.request = {};
    auth.promptAsync.mockReturnValue(Promise.resolve());
  });

  it('names the confirm button after the deletion it re-authenticates for', () => {
    renderSheet();
    const btn = screen.getByRole('button', { name: CONFIRM });
    expect(btn).toBeInTheDocument();
    expect(btn).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('announces the confirm button as disabled while the OAuth request is not ready', () => {
    auth.request = null;
    renderSheet();
    expect(screen.getByRole('button', { name: CONFIRM })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('names the cancel button after what keeping the account means', () => {
    const onCancel = renderSheet();
    fireEvent.click(screen.getByRole('button', { name: CANCEL }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('reaches both controls by accessible name', () => {
    renderSheet();
    expect(screen.getByLabelText(CONFIRM)).toBeInTheDocument();
    expect(screen.getByLabelText(CANCEL)).toBeInTheDocument();
  });

  it('prompts Google when the confirm button is enabled', () => {
    renderSheet();
    fireEvent.click(screen.getByRole('button', { name: CONFIRM }));
    expect(auth.promptAsync).toHaveBeenCalled();
  });
});
