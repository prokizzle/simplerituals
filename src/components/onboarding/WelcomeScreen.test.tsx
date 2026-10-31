import { beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { WelcomeScreen } from './WelcomeScreen';

const providers = vi.hoisted(() => ({ any: true }));
vi.mock('../../auth/signInProviders', () => ({
  get hasAnySignInProvider() {
    return providers.any;
  },
}));

beforeEach(() => {
  providers.any = true;
});

describe('WelcomeScreen', () => {
  it('renders the personal promise without starter-list copy', () => {
    render(<WelcomeScreen onNext={() => {}} onSignIn={() => {}} />);
    expect(screen.getByText(/One small ritual/)).toBeInTheDocument();
    expect(
      screen.getByText('Create one ritual in your own words in about a minute.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/thoughtful starter list/i)).toBeNull();
    expect(screen.getByText('Sign in')).toBeInTheDocument();
  });

  it('marks the hero as a heading so a screen reader can land on it', () => {
    render(<WelcomeScreen onNext={() => {}} />);
    expect(screen.getByRole('heading', { name: /One small ritual/ })).toBeInTheDocument();
  });

  it('calls onSignIn when the sign-in link is pressed', () => {
    const onSignIn = vi.fn();
    render(<WelcomeScreen onNext={() => {}} onSignIn={onSignIn} />);
    fireEvent.click(screen.getByText('Sign in'));
    expect(onSignIn).toHaveBeenCalledOnce();
  });

  it('falls back to onNext when onSignIn is not provided', () => {
    const onNext = vi.fn();
    render(<WelcomeScreen onNext={onNext} />);
    fireEvent.click(screen.getByText('Sign in'));
    expect(onNext).toHaveBeenCalledOnce();
  });

  it('names the sign-in control, whose text spans two nested Texts', () => {
    // Without an explicit label the derived name runs the whole sentence
    // together ("Already have an account? Sign in").
    render(<WelcomeScreen onNext={() => {}} onSignIn={() => {}} />);
    expect(
      screen.getByRole('button', { name: 'Sign in to an existing account' })
    ).toBeInTheDocument();
  });

  it('hides the sign-in link when the build has no sign-in provider', () => {
    // Anonymous-only Android: there is no account to sign in to, and the
    // sheet behind the link would offer no provider.
    providers.any = false;
    render(<WelcomeScreen onNext={() => {}} onSignIn={() => {}} />);
    expect(screen.queryByText('Sign in')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign in to an existing account' })).toBeNull();
    expect(screen.getByText(/One small ritual/)).toBeInTheDocument();
  });
});
