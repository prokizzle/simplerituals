import { describe, it, expect, vi } from 'vitest';

// These tests pin the dormant 1.0 paid policy (decision 036); the shipped, free-for-all
// behaviour is tested beside them.
vi.mock('../config/windowAccess', async () =>
  (await import('../config/fullDayPaidAccess.testutil')).fullDayPaidAccess());
import { render, screen, fireEvent } from '@testing-library/react';
import { PackRow } from './PackRow';
import { PACKS } from '../data/packs';

const freePack = PACKS.find((p) => p.free)!;
const paidPack = PACKS.find((p) => !p.free)!;

describe('PackRow', () => {
  it('renders the pack name and a preview affordance', () => {
    render(<PackRow pack={freePack} onPreview={() => {}} accent="#000000" />);
    expect(screen.getByText(freePack.name)).toBeInTheDocument();
    expect(screen.getByText('Preview')).toBeInTheDocument();
  });

  it('shows the Plus badge for non-free packs', () => {
    render(<PackRow pack={paidPack} onPreview={() => {}} accent="#000000" />);
    expect(screen.getByText('Plus')).toBeInTheDocument();
  });

  it('hides the Plus badge for free packs', () => {
    render(<PackRow pack={freePack} onPreview={() => {}} accent="#000000" />);
    expect(screen.queryByText('Plus')).not.toBeInTheDocument();
  });

  it('calls onPreview when pressed', () => {
    const onPreview = vi.fn();
    render(<PackRow pack={freePack} onPreview={onPreview} accent="#000000" />);
    fireEvent.click(screen.getByText('Preview'));
    expect(onPreview).toHaveBeenCalledOnce();
  });
});
