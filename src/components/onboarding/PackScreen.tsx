import React from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  useWindowDimensions
} from 'react-native';
import { Touchable } from '../Touchable';
import { Colors } from '../../design-tokens/colors';
import { STACK_FONT_SCALE, Typography } from '../../design-tokens/typography';
import { PACK_OPTIONS } from './types';
import type { PackScreenProps } from './types';
import { Radius } from '../../design-tokens/spacing';

export function PackScreen({
  selectedId,
  hasCustomRitual = false,
  customRitualName,
  options = PACK_OPTIONS,
  onSelect,
  onStartCustom,
  heroRef,
}: PackScreenProps) {
  const stacked = useWindowDimensions().fontScale > STACK_FONT_SCALE;
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text ref={heroRef} accessibilityRole="header" style={styles.heroText}>What would make tomorrow feel a little better<Text style={{ color: Colors.accent }}>?</Text></Text>
      <Text style={styles.subheadline}>Begin with one act you can return to. You can grow the list whenever it feels useful.</Text>
      <View style={styles.choices}>
        {onStartCustom && (
          <Touchable
            style={[styles.customChoice, stacked && styles.customChoiceStacked, hasCustomRitual && styles.customChoiceSelected]}
            onPress={onStartCustom}
            accessibilityRole="radio"
            accessibilityLabel={customRitualName ? `Edit ${customRitualName}` : 'Create one personal ritual'}
            accessibilityState={{ checked: hasCustomRitual }}
            aria-checked={hasCustomRitual}
          >
            <View style={[styles.customCopy, stacked && styles.customCopyStacked]}>
              <Text style={styles.customLabel}>{customRitualName ? 'YOUR FIRST RITUAL' : 'MAKE IT PERSONAL'}</Text>
              <Text style={styles.customTitle}>{customRitualName ?? 'Create one ritual'}</Text>
              <Text style={styles.customDetail}>{customRitualName ? 'Tap to make a change' : 'Name it, choose its moment, keep it small.'}</Text>
            </View>
            <Text style={styles.customAction}>{customRitualName ? 'Edit' : 'Create'}</Text>
          </Touchable>
        )}
        {options.length > 0 && (
          <>
            <Text style={styles.orLabel}>OR START WITH A READY-MADE LIST</Text>
            <View style={styles.packList}>
              {options.map((p, index) => {
                const selected = !hasCustomRitual && p.id === selectedId;
                return (
                  <Touchable
                    key={p.id}
                    style={[styles.packRow, index < options.length - 1 && styles.packDivider]}
                    onPress={() => onSelect(p.id)}
                    accessibilityRole="radio"
                    accessibilityLabel={`${p.name}, ${p.count} rituals`}
                    accessibilityState={{ checked: selected }}
                    aria-checked={selected}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.packTitle}>{p.name}</Text>
                      <Text style={styles.packDetail}>{p.sub} · {p.count} rituals</Text>
                    </View>
                    <View style={[styles.radio, selected && styles.radioSelected]}>
                      {selected && <View style={styles.radioDot} />}
                    </View>
                  </Touchable>
                );
              })}
            </View>
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: 32, paddingTop: 18, paddingBottom: 24 },
  heroText: { fontFamily: Typography.largeTitle.fontFamily, fontSize: 36, lineHeight: 41, color: Colors.textPrimary, letterSpacing: -0.4 },
  subheadline: { ...Typography.subheadline, marginTop: 12, color: Colors.textTertiary },
  choices: { marginTop: 28 },
  customChoice: { minHeight: 132, padding: 20, borderRadius: Radius.md, backgroundColor: Colors.accentSoft, justifyContent: 'space-between', flexDirection: 'row', alignItems: 'flex-end' },
  // At large text the action moves below the copy, which otherwise breaks words mid-way (goodparts-2tz).
  customChoiceStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  customChoiceSelected: { backgroundColor: '#DCE9D8' },
  customCopy: { flex: 1, paddingRight: 18 },
  customCopyStacked: { flex: 0, paddingRight: 0 },
  customLabel: { ...Typography.captionBold, color: Colors.accentText, letterSpacing: 1.5 },
  customTitle: { ...Typography.title2, fontSize: 24, marginTop: 18 },
  customDetail: { ...Typography.caption, color: 'rgba(31,51,32,0.72)', marginTop: 5 },
  customAction: { ...Typography.captionBold, color: Colors.accentText, minHeight: 44, textAlignVertical: 'center', alignSelf: 'flex-end' },
  orLabel: { ...Typography.captionBold, color: Colors.textSecondary, letterSpacing: 1.2, marginTop: 26, marginBottom: 10 },
  packList: { backgroundColor: Colors.surface, borderRadius: Radius.md, paddingHorizontal: 16 },
  packRow: { minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: 16 },
  packDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.hairlineSolid },
  packTitle: { ...Typography.bodyMedium, fontSize: 16 },
  packDetail: { ...Typography.caption, color: Colors.textSecondary, marginTop: 3 },
  radio: { width: 22, height: 22, borderRadius: Radius.pill, borderWidth: 1.5, borderColor: 'rgba(30,30,30,0.18)', alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: Colors.accent },
  radioDot: { width: 10, height: 10, borderRadius: Radius.pill, backgroundColor: Colors.accent },
});
