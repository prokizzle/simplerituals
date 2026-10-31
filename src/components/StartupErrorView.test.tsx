import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AccessibilityInfo } from 'react-native';
import { StartupErrorView } from './StartupErrorView';

describe('StartupErrorView', () => {
  let announce: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    announce = vi.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });
  afterEach(() => {
    announce.mockRestore();
  });

  it('explains the failure and retries without requiring a restart', () => {
    const retry = vi.fn();
    render(<StartupErrorView onRetry={retry} />);
    expect(screen.getByText('Couldn’t load your rituals')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading your rituals' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('names what the retry button retries rather than repeating its glyph text', () => {
    render(<StartupErrorView onRetry={vi.fn()} />);
    const retryButton = screen.getByRole('button', { name: 'Retry loading your rituals' });
    expect(retryButton).toHaveAttribute('aria-label', 'Retry loading your rituals');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  // accessibilityLiveRegion is Android-only: VoiceOver heard nothing when startup failed.
  it('speaks the failure and the reassurance once, when it appears', () => {
    const { rerender } = render(<StartupErrorView onRetry={vi.fn()} />);
    expect(announce).toHaveBeenCalledExactlyOnceWith(
      'Couldn’t load your rituals. Check your connection and try again. Your saved rituals are still safe.',
    );

    rerender(<StartupErrorView onRetry={vi.fn()} />);
    expect(announce).toHaveBeenCalledOnce();
  });

  it('marks the title as a heading', () => {
    render(<StartupErrorView onRetry={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Couldn’t load your rituals' })).toBeInTheDocument();
  });
});
