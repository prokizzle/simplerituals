import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PackPreviewSheet } from './PackPreviewSheet';
import { PACKS } from '../data/packs';

describe('PackPreviewSheet', () => {
  it('gives the close control a labelled 44pt touch target', () => {
    render(<PackPreviewSheet pack={PACKS[0]} currentId={null} accent="#000" onClose={vi.fn()} onSwitch={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Close pack preview' })).toHaveStyle({ width: '44px', height: '44px' });
  });
});
