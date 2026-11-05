import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Alert } from 'react-native';
import { AddRitualSheet } from './AddRitualSheet';

const track = vi.hoisted(() => vi.fn());
vi.mock('../analytics/analytics', () => ({ track }));

const ritual = {
  id: 'r1',
  n: 'Morning stretch',
  sub: '',
  t: '07:30',
  tier: 'should' as const,
  done: false,
};

describe('AddRitualSheet', () => {
  // Today and onboarding each open their own editor, so the sheet counts itself (Copilot on #1390).
  it('reports the editor when it opens, and nothing while it is closed (goodparts-1fnw)', () => {
    track.mockClear();
    const { rerender } = render(<AddRitualSheet visible={false} onClose={() => {}} onSave={vi.fn()} />);
    expect(track).not.toHaveBeenCalled();
    rerender(<AddRitualSheet visible onClose={() => {}} onSave={vi.fn()} />);
    expect(track.mock.calls).toEqual([['screen_viewed', { screen: 'editor' }]]);
  });

  it('starts blank and keeps unsupported schedule settings out of the form', () => {
    render(<AddRitualSheet visible onClose={() => {}} onSave={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Cancel new ritual' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Name your ritual')).toHaveValue('');
    expect(screen.queryByText('Recurrence')).toBeNull();
    expect(screen.queryByText('Notify me gently')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save ritual' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('lets the caller constrain and preselect the ritual window', async () => {
    const onSave = vi.fn();
    render(
      <AddRitualSheet
        visible
        initialWindow="evening"
        availableWindows={['morning', 'evening']}
        onClose={() => {}}
        onSave={onSave}
      />,
    );

    expect(screen.queryByRole('radio', { name: 'Afternoon window' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Ritual name'), {
      target: { value: 'Evening reset' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save ritual' }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ window: 'evening' }));
    });
  });

  it('disables cancel and delete while a save is in progress', async () => {
    let resolveSave!: () => void;
    const pendingSave = new Promise<void>((resolve) => {
      resolveSave = resolve;
    });
    render(
      <AddRitualSheet
        visible
        ritual={ritual}
        onClose={vi.fn()}
        onSave={() => pendingSave}
        onDelete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save ritual' }));

    expect(screen.getByRole('button', { name: 'Cancel editing' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete ritual' })).toBeDisabled();
    resolveSave();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Cancel editing' })).not.toBeDisabled();
    });
  });

  it('stays open when the save reports a persistence failure', async () => {
    const onClose = vi.fn();
    render(
      <AddRitualSheet
        visible
        ritual={ritual}
        onClose={onClose}
        onSave={async () => false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save ritual' }));

    await waitFor(() => {
      expect(screen.getByText('Save')).toBeInTheDocument();
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows deletion progress until persistence finishes', async () => {
    let resolveDelete!: (deleted: boolean) => void;
    const onClose = vi.fn();
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(
      <AddRitualSheet
        visible
        ritual={ritual}
        onClose={onClose}
        onSave={vi.fn()}
        onDelete={() => new Promise((resolve) => {
          resolveDelete = resolve;
        })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete ritual' }));
    const deleteAction = alert.mock.calls[0][2]?.find((button) => button.text === 'Delete');
    deleteAction?.onPress?.();

    // The control is icon-only now, so progress is carried by the accessible name
    // and aria-busy rather than a visible "Deleting…" label.
    expect(await screen.findByRole('button', { name: 'Deleting ritual' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel editing' })).toBeDisabled();
    resolveDelete(true);
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    alert.mockRestore();
  });

  it('stays open when deletion reports a persistence failure', async () => {
    const onClose = vi.fn();
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(
      <AddRitualSheet
        visible
        ritual={ritual}
        onClose={onClose}
        onSave={vi.fn()}
        onDelete={async () => false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete ritual' }));
    const deleteAction = alert.mock.calls[0][2]?.find((button) => button.text === 'Delete');
    deleteAction?.onPress?.();

    await waitFor(() => {
      // Back to the idle accessible name — the sheet stayed open and the control
      // is tappable again.
      expect(screen.getByRole('button', { name: 'Delete ritual' })).toBeInTheDocument();
    });
    expect(onClose).not.toHaveBeenCalled();
    alert.mockRestore();
  });
});
