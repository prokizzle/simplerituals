import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { WelcomeScreen } from './WelcomeScreen';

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
});
