import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PackPreviewFooter } from './PackPreviewFooter';

describe('PackPreviewFooter (goodparts-2wl)', () => {
  it('reads the current-set line without its check mark', () => {
    render(<PackPreviewFooter accent="#336655" isCurrent packName="Slow Morning" onSwitch={() => {}} />);
    expect(screen.getByLabelText('This is your current set')).toBeInTheDocument();
    expect(screen.getByText('✓')).toHaveAttribute('aria-hidden', 'true');
  });
});
