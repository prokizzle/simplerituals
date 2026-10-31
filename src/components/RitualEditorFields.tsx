import React from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions
} from 'react-native';
import { Touchable } from './Touchable';
import { Colors } from '../design-tokens/colors';
import { STACK_FONT_SCALE, Typography } from '../design-tokens/typography';
import { TimeOfDay, TIMES, TIERS, Tier } from '../data/rituals';
import { Radius } from '../design-tokens/spacing';

export interface RitualEditorValue {
  name: string;
  tier: Tier;
  time: string;
  window: TimeOfDay;
}

interface RitualEditorFieldsProps {
  value: RitualEditorValue;
  availableWindows: TimeOfDay[];
  onChange: (value: RitualEditorValue) => void;
}

export function validRitualTime(value: string): boolean {
  if (!value) return true;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function RitualEditorFields({
  value,
  availableWindows,
  onChange,
}: RitualEditorFieldsProps) {
  const change = (changes: Partial<RitualEditorValue>) => onChange({ ...value, ...changes });
  // At large text the option grids stack one per row; side by side they break words mid-way (goodparts-2tz).
  const stacked = useWindowDimensions().fontScale > STACK_FONT_SCALE;

  return (
    <>
      <TextInput
        style={styles.nameInput}
        value={value.name}
        onChangeText={(name) => change({ name })}
        placeholder="Name your ritual"
        placeholderTextColor={Colors.textMuted}
        autoFocus
        maxLength={80}
        accessibilityLabel="Ritual name"
      />

      <Text style={styles.eyebrow}>WINDOW</Text>
      <View style={[styles.windowGrid, stacked && styles.gridStacked]} accessibilityRole="radiogroup">
        {availableWindows.map((window) => {
          const selected = value.window === window;
          return (
            <Touchable
              key={window}
              style={[styles.windowButton, stacked && styles.buttonStacked, selected && styles.selectedButton]}
              onPress={() => change({ window })}
              accessibilityRole="radio"
              accessibilityLabel={`${TIMES[window].label} window`}
              accessibilityState={{ checked: selected }}
            >
              <Text style={[styles.windowLabel, selected && styles.selectedText]}>
                {TIMES[window].label}
              </Text>
            </Touchable>
          );
        })}
      </View>

      <Text style={styles.eyebrow}>PRIORITY</Text>
      <View style={[styles.tierGrid, stacked && styles.gridStacked]} accessibilityRole="radiogroup">
        {(Object.entries(TIERS) as [Tier, typeof TIERS.must][]).map(([key, config]) => {
          const selected = value.tier === key;
          return (
            <Touchable
              key={key}
              style={[styles.tierButton, stacked && styles.buttonStacked, selected && styles.selectedButton]}
              onPress={() => change({ tier: key })}
              accessibilityRole="radio"
              accessibilityLabel={`${config.label} priority`}
              accessibilityState={{ checked: selected }}
            >
              <Text style={[styles.tierMark, selected && styles.selectedText]}>{config.mark}</Text>
              <Text style={[styles.tierLabel, selected && styles.selectedText]}>{config.label}</Text>
            </Touchable>
          );
        })}
      </View>

      <Text style={styles.eyebrow}>DISPLAY TIME · OPTIONAL</Text>
      <TextInput
        style={[styles.timeInput, !validRitualTime(value.time) && styles.invalidInput]}
        value={value.time}
        onChangeText={(time) => change({ time })}
        placeholder="07:30"
        placeholderTextColor={Colors.textMuted}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        accessibilityLabel="Display time"
      />
      {!validRitualTime(value.time) && (
        <Text style={styles.errorText}>Use 24-hour time, like 07:30.</Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  nameInput: { fontFamily: Typography.count.fontFamily, fontSize: 30, color: '#1A1A1A', paddingVertical: 20, borderBottomWidth: 1, borderBottomColor: 'rgba(30,30,30,0.1)', marginBottom: 24 },
  eyebrow: { ...Typography.sectionEyebrow, color: Colors.textSecondary, marginBottom: 10, marginTop: 8 },
  windowGrid: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  windowButton: { flex: 1, minHeight: 44, paddingHorizontal: 10, borderRadius: Radius.sm, borderWidth: 1.5, borderColor: 'rgba(30,30,30,0.1)', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  windowLabel: { fontFamily: Typography.captionBold.fontFamily, fontSize: 12, fontWeight: '700', color: Colors.charcoal },
  tierGrid: { flexDirection: 'row', gap: 8, marginBottom: 24 },
  gridStacked: { flexDirection: 'column' },
  buttonStacked: { flex: 0 },
  tierButton: { flex: 1, minHeight: 60, padding: 10, borderRadius: Radius.sm, borderWidth: 1.5, borderColor: 'rgba(30,30,30,0.1)', backgroundColor: '#fff', justifyContent: 'center', gap: 4 },
  selectedButton: { borderColor: Colors.accent, backgroundColor: Colors.accent + '14' },
  tierMark: { fontFamily: Typography.title3Serif.fontFamily, fontSize: 18, lineHeight: 20, color: Colors.textSecondary },
  tierLabel: { fontFamily: Typography.captionBold.fontFamily, fontSize: 11, fontWeight: '700', color: '#1A1A1A' },
  selectedText: { color: Colors.accent },
  timeInput: { minHeight: 52, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.hairline, backgroundColor: '#fff', paddingHorizontal: 16, fontFamily: Typography.bodyMedium.fontFamily, fontSize: 16, color: Colors.charcoal },
  invalidInput: { borderColor: '#A33A32' },
  errorText: { ...Typography.caption, color: '#A33A32', marginTop: 6 },
});
