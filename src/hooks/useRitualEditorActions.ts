import { useState } from 'react';
import { Alert } from 'react-native';
import { validRitualTime, type RitualEditorValue } from '../components/RitualEditorFields';

type SaveHandler = (
  value: RitualEditorValue,
) => void | boolean | Promise<void | boolean>;
type DeleteHandler = () => void | boolean | Promise<void | boolean>;

export function useRitualEditorActions(
  value: RitualEditorValue,
  onSave: SaveHandler,
  onDelete: DeleteHandler | undefined,
  onClose: () => void,
) {
  const [operation, setOperation] = useState<'save' | 'delete' | null>(null);
  const busy = operation !== null;
  const canSave = !!value.name.trim() && validRitualTime(value.time) && !busy;

  const handleSave = async () => {
    if (!canSave) return;
    setOperation('save');
    try {
      const saved = await onSave({
        ...value,
        name: value.name.trim(),
        time: value.time,
      });
      if (saved !== false) onClose();
    } finally {
      setOperation(null);
    }
  };

  const confirmDelete = () => {
    if (busy || !onDelete) return;
    Alert.alert('Delete this ritual?', 'This removes it from your list.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setOperation('delete');
          try {
            const deleted = await onDelete();
            if (deleted !== false) onClose();
          } finally {
            setOperation(null);
          }
        },
      },
    ]);
  };

  return {
    busy,
    canSave,
    confirmDelete,
    deleting: operation === 'delete',
    handleSave,
    saving: operation === 'save',
  };
}
