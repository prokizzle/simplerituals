import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SettingsHeader } from './SettingsHeader';

describe('SettingsHeader', () => {
  it('gives the back control a 44pt touch target', () => {
    render(<SettingsHeader onBack={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Back to today' })).toHaveStyle({ width: '44px', height: '44px' });
  });
});
