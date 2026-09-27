import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PackPreviewSheet } from './PackPreviewSheet';
import { PACKS } from '../data/packs';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('../hooks/useReducedMotion', () => ({
  useReducedMotion: () => motion.reduced,
}));

describe('PackPreviewSheet', () => {
  beforeEach(() => {
    motion.reduced = false;
  });

  it('gives the close control a labelled 44pt touch target', () => {
    render(<PackPreviewSheet pack={PACKS[0]} currentId={null} accent="#000" onClose={vi.fn()} onSwitch={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Close pack preview' })).toHaveStyle({ width: '44px', height: '44px' });
  });

  it('closes immediately when reduced motion is on', () => {
    motion.reduced = true;
    const { rerender } = render(
      <PackPreviewSheet pack={PACKS[0]} currentId={null} accent="#000" onClose={vi.fn()} onSwitch={vi.fn()} />
    );

    expect(screen.getByText(PACKS[0].name)).toBeInTheDocument();

    rerender(
      <PackPreviewSheet pack={null} currentId={null} accent="#000" onClose={vi.fn()} onSwitch={vi.fn()} />
    );

    expect(screen.queryByText(PACKS[0].name)).toBeNull();
  });
});
