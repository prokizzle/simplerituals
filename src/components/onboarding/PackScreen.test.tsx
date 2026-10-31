import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PackScreen } from './PackScreen';
import { PACK_OPTIONS } from './types';

describe('PackScreen', () => {
  it('renders all pack options', () => {
    render(<PackScreen selectedId={PACK_OPTIONS[0].id} onSelect={() => {}} />);
    for (const p of PACK_OPTIONS) {
      expect(screen.getByText(p.name)).toBeInTheDocument();
    }
  });

  it('marks the question as a heading so a screen reader can land on it', () => {
    render(<PackScreen selectedId={PACK_OPTIONS[0].id} onSelect={() => {}} />);
    expect(screen.getByRole('heading', { name: /What would make tomorrow feel/ })).toBeInTheDocument();
  });

  it('calls onSelect with the pack id when a pack is pressed', () => {
    const onSelect = vi.fn();
    render(<PackScreen selectedId={PACK_OPTIONS[0].id} onSelect={onSelect} />);
    fireEvent.click(screen.getByText(PACK_OPTIONS[1].name));
    expect(onSelect).toHaveBeenCalledWith(PACK_OPTIONS[1].id);
  });

  it('starts a custom ritual when the empty-list action is pressed', () => {
    const onStartCustom = vi.fn();
    render(
      <PackScreen
        selectedId={PACK_OPTIONS[0].id}
        onSelect={() => {}}
        onStartCustom={onStartCustom}
      />,
    );
    fireEvent.click(screen.getByText('Create one ritual'));
    expect(onStartCustom).toHaveBeenCalledOnce();
  });

  it('hides the custom ritual action when no handler is provided', () => {
    render(<PackScreen selectedId={PACK_OPTIONS[0].id} onSelect={() => {}} />);

    expect(screen.queryByText('Create one ritual')).toBeNull();
  });

  it('shows the custom ritual as selected instead of the starter pack', () => {
    render(
      <PackScreen
        selectedId={PACK_OPTIONS[0].id}
        hasCustomRitual
        customRitualName="Drink tea slowly"
        onSelect={() => {}}
        onStartCustom={() => {}}
      />,
    );

    expect(screen.getByRole('radio', { name: 'Edit Drink tea slowly' })).toBeChecked();
    expect(screen.getByRole('radio', { name: new RegExp(PACK_OPTIONS[0].name) })).not.toBeChecked();
  });

  it('renders only the pack options available to this user', () => {
    render(
      <PackScreen
        selectedId={PACK_OPTIONS[0].id}
        options={[PACK_OPTIONS[0]]}
        onSelect={() => {}}
      />,
    );
    expect(screen.getByText(PACK_OPTIONS[0].name)).toBeInTheDocument();
    expect(screen.queryByText(PACK_OPTIONS[1].name)).toBeNull();
  });

  it('hides the ready-made list section when no packs are available', () => {
    render(
      <PackScreen
        selectedId=""
        options={[]}
        onSelect={() => {}}
        onStartCustom={() => {}}
      />,
    );

    expect(screen.queryByText('OR START WITH A READY-MADE LIST')).toBeNull();
    expect(screen.getByText('Create one ritual')).toBeInTheDocument();
  });

  it('names each pack radio so the options are distinguishable', () => {
    render(<PackScreen selectedId={PACK_OPTIONS[0].id} onSelect={() => {}} />);
    const first = PACK_OPTIONS[0];
    expect(
      screen.getByRole('radio', { name: `${first.name}, ${first.count} rituals` })
    ).toBeInTheDocument();
  });
});
