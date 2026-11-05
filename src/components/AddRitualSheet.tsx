import React, { useEffect, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { CHROME_MAX_FONT_SCALE, Typography } from '../design-tokens/typography';
import { Ritual, TimeOfDay } from '../data/rituals';
import {
  RitualEditorFields,
  RitualEditorValue,
} from './RitualEditorFields';
import { useRitualEditorActions } from '../hooks/useRitualEditorActions';
import { Feather } from '@expo/vector-icons';
import { getModalAnimationType, useReducedMotion } from '../hooks/useReducedMotion';
import { useScreenViewTelemetry } from '../analytics/useScreenViewTelemetry';
import { Radius } from '../design-tokens/spacing';

export type { RitualEditorValue } from './RitualEditorFields';

interface AddRitualSheetProps {
  visible: boolean;
  ritual?: Ritual | null;
  initialWindow?: TimeOfDay;
  availableWindows?: TimeOfDay[];
  onClose: () => void;
  onSave: (data: RitualEditorValue) => void | boolean | Promise<void | boolean>;
  onDelete?: () => void | boolean | Promise<void | boolean>;
}

const ALL_WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

function valueForRitual(
  ritual: Ritual | null | undefined,
  initialWindow: TimeOfDay,
): RitualEditorValue {
  if (!ritual) return { name: '', tier: 'should', time: '', window: initialWindow };
  return {
    name: ritual.n,
    tier: ritual.tier,
    time: ritual.t,
    window: initialWindow,
  };
}

export function AddRitualSheet({
  visible,
  ritual,
  initialWindow = 'morning',
  availableWindows = ALL_WINDOWS,
  onClose,
  onSave,
  onDelete,
}: AddRitualSheetProps) {
  const [value, setValue] = useState(() => valueForRitual(ritual, initialWindow));
  const reducedMotion = useReducedMotion();
  // Counted here, not by a caller: Today and onboarding each open their own editor (decision 035).
  useScreenViewTelemetry('editor', visible);
  const editing = !!ritual;
  const {
    busy,
    canSave,
    confirmDelete,
    deleting,
    handleSave,
    saving,
  } = useRitualEditorActions(value, onSave, onDelete, onClose);

  useEffect(() => {
    if (visible) setValue(valueForRitual(ritual, initialWindow));
  }, [initialWindow, ritual, visible]);

  return (
    <Modal
      visible={visible}
      animationType={getModalAnimationType(reducedMotion)}
      presentationStyle="pageSheet"
      onRequestClose={busy ? () => {} : onClose}
    >
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.handle} />
        {/* Toolbar sits OUTSIDE the ScrollView so it stays put when the keyboard is
            up. Delete used to live at the bottom of the scroll content, which the
            keyboard covered exactly when someone was editing the name. */}
        <View style={styles.headerRow}>
          <View style={styles.leftCluster}>
            <Touchable
              onPress={onClose} disabled={busy}
              style={[styles.headerAction, busy && styles.disabledAction]}
              accessibilityRole="button" accessibilityLabel={editing ? 'Cancel editing' : 'Cancel new ritual'}
              accessibilityState={{ disabled: busy }}
            >
              <Text maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={styles.cancelText}>Cancel</Text>
            </Touchable>
            {/* Grouped with Cancel, deliberately not beside Save: the two
                destructive-ish actions sit together and the primary stays isolated. */}
            {editing && onDelete && (
              <Touchable
                onPress={confirmDelete} disabled={busy}
                style={[styles.deleteButton, busy && styles.disabledAction]}
                accessibilityRole="button"
                accessibilityLabel={deleting ? 'Deleting ritual' : 'Delete ritual'}
                accessibilityState={{ disabled: busy, busy: deleting }}
              >
                <Feather name="trash-2" size={18} color={Colors.destructive} />
              </Touchable>
            )}
          </View>
          {/* Absolutely centred, not a flex sibling: the left cluster's width changes
              with the trash icon (edit vs new), so `space-between` — or a flex:1 title —
              would shift the heading between the two modes.

              pointerEvents lives on this WRAPPING VIEW, not on the Text. A full-width
              overlay sits on top of Cancel and Save, and Android does not reliably honour
              pointerEvents on a Text — which would have made both buttons dead there. */}
          <View style={styles.titleWrap} pointerEvents="none">
            <Text maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={styles.eyebrow}>{editing ? 'EDIT RITUAL' : 'NEW RITUAL'}</Text>
          </View>
          <Touchable
            onPress={handleSave}
            disabled={!canSave}
            style={[styles.saveButton, !canSave && styles.saveButtonDisabled]}
            accessibilityRole="button"
            accessibilityLabel="Save ritual"
            accessibilityState={{ disabled: !canSave }}
          >
            <Text maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} style={styles.saveText}>{saving ? 'Saving…' : 'Save'}</Text>
          </Touchable>
        </View>
        {/* The name field autofocuses, so the keyboard is up from the first frame:
            iOS scrolls the focused field (and the time field's error) above it, and
            a downward drag puts it away. Android resizes the window instead. */}
        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.bodyContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          <RitualEditorFields
            value={value}
            availableWindows={availableWindows}
            onChange={setValue}
          />

          <Text style={styles.note}>Keep it small enough to return to tomorrow.</Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.surface },
  handle: { width: 36, height: 5, borderRadius: Radius.pill, backgroundColor: 'rgba(30,30,30,0.15)', alignSelf: 'center', marginTop: 10 },
  body: { flex: 1 },
  bodyContent: { paddingHorizontal: 24, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingHorizontal: 24, position: 'relative' },
  leftCluster: { flexDirection: 'row', alignItems: 'center' },
  headerAction: { minWidth: 64, minHeight: 44, justifyContent: 'center' },
  cancelText: { fontFamily: Typography.body.fontFamily, fontSize: 15, color: Colors.textTertiary },
  titleWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  eyebrow: { ...Typography.sectionEyebrow, color: Colors.textSecondary, textAlign: 'center' },
  saveButton: { minWidth: 64, minHeight: 44, paddingHorizontal: 16, borderRadius: Radius.pill, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  saveButtonDisabled: { opacity: 0.4 },
  saveText: { fontFamily: Typography.captionBold.fontFamily, fontSize: 13, fontWeight: '600', color: '#fff' },
  disabledAction: { opacity: 0.45 },
  note: { ...Typography.caption, color: Colors.textSecondary, fontStyle: 'italic', textAlign: 'center', marginTop: 24 },
  // 44pt hit target around an 18pt glyph, per the accessibility contract.
  deleteButton: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
