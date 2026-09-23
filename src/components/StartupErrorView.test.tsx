import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { StartupErrorView } from './StartupErrorView';

describe('StartupErrorView', () => {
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
});
