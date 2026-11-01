import { beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { StyleSheet } from 'react-native';
import { HitTarget } from '../../design-tokens/spacing';
import { Touchable } from '../Touchable';
import { WelcomeScreen } from './WelcomeScreen';

// Records the props the sign-in Touchable receives so its hit area can be read; it still renders
// the real Touchable.
vi.mock('../Touchable', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../Touchable')>();
  return { Touchable: vi.fn(actual.Touchable) };
});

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

  it('gives the 13pt sign-in link a hit area of at least 44pt and 48dp', () => {
    // The link is one line of 13pt caption; its Touchable had only alignSelf and a margin.
    render(<WelcomeScreen onNext={() => {}} onSignIn={() => {}} />);
    const calls = vi.mocked(Touchable).mock.calls.map(([props]) => props);
    const props = calls.findLast((call) => call.accessibilityLabel === 'Sign in to an existing account');
    if (!props) throw new Error('no sign-in link rendered');
    const { minHeight, minWidth } = StyleSheet.flatten(props.style) as { minHeight: number; minWidth: number };
    for (const minimum of [HitTarget.min, HitTarget.android]) {
      expect(minHeight).toBeGreaterThanOrEqual(minimum);
      expect(minWidth).toBeGreaterThanOrEqual(minimum);
    }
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
