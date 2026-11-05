import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Modal,
  Alert
} from 'react-native';
import { Touchable } from './Touchable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { PACKS, FILTERS, Pack } from '../data/packs';
import { CurrentSetCard } from './CurrentSetCard';
import { PackRow } from './PackRow';
import { TIMES } from '../data/rituals';
import { useRitualStore } from '../store/ritualStore';
import { useRevenueCat } from '../revenuecat/provider';
import { PaywallView } from './PaywallView';
import { isPackUnlocked, isProPack } from '../config/windowAccess';
import { PackPreviewSheet } from './PackPreviewSheet';
import { getModalAnimationType, useReducedMotion } from '../hooks/useReducedMotion';
import { Radius } from '../design-tokens/spacing';

export function PacksView() {
  const { isPro } = useRevenueCat();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const activePackId = useRitualStore((s) => s.activePackId);
  const switchToPack = useRitualStore((s) => s.switchToPack);
  const [paywallVisible, setPaywallVisible] = useState(false);
  const [preview, setPreview] = useState<Pack | null>(null);
  const [activeFilter, setActiveFilter] = useState('all');

  const current = PACKS.find((p) => p.id === activePackId) || PACKS[0];
  const others = PACKS.filter((p) => p.id !== current.id);
  const featured = others[0];

  let grid = others.slice(1);
  if (activeFilter === 'morn') grid = grid.filter((p) => p.tone === 'morning');
  if (activeFilter === 'focus') grid = grid.filter((p) => p.tone === 'afternoon');
  if (activeFilter === 'wind') grid = grid.filter((p) => p.tone === 'evening');
  if (activeFilter === 'plus') grid = grid.filter((p) => isProPack(p));

  const handleSwitch = async (pack: Pack) => {
    if (!isPackUnlocked(pack, isPro)) {
      setPreview(null);
      setPaywallVisible(true);
      return;
    }
    // A second tap while the first switch is still running resolves false
    // because the store refuses concurrent switches — not because anything
    // failed. Dropping it here keeps that from raising a false alarm.
    if (useRitualStore.getState().isSwitching) return;
    // switchToPack resolves false for a rejected or timed-out pack write, and
    // dismissing the sheet before the promise settled made that outcome look
    // exactly like success: the user watched the preview close and landed back
    // on the set they already had, with nothing said. Wait for the answer, and
    // close only on a switch that is known to have landed.
    const applied = await switchToPack(pack);
    if (!applied) {
      Alert.alert(
        'Could not switch sets',
        'Your rituals were not changed. Check your connection and try again.',
      );
      return;
    }
    setPreview(null);
  };

  // The Rituals+ chip filters to the packs the policy sells; with none on sale it would show an
  // empty list, so it goes (decision 036).
  const visibleFilters = PACKS.some((p) => isProPack(p)) ? FILTERS : FILTERS.filter((f) => f.id !== 'plus');

  const SKY = TIMES[featured.tone];

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={[Typography.sectionEyebrow, { color: Colors.textMuted }]}>LIBRARY</Text>
          <Text style={Typography.largeTitle}>Borrowed rituals<Text style={{ color: Colors.accent }}>.</Text></Text>
          <Text style={[Typography.subheadline, { marginTop: 10, color: Colors.textSecondary, fontStyle: 'italic', lineHeight: 22 }]}>
            Each pack is a complete ritual set. Adopt one and it replaces your current rituals. Switch back any time from the Library.
          </Text>
        </View>

        {/* Current set card */}
        <CurrentSetCard pack={current} onPreview={() => setPreview(current)} accent={Colors.accent} />

        {/* Editor's Pick hero */}
        <View style={styles.featuredCard}>
          <View style={[styles.featuredHero, { backgroundColor: `${SKY.skyTop}44` }]}>
            <View style={[styles.featuredSky, { backgroundColor: SKY.skyMid }]} />
            <View style={[styles.featuredSkyBot, { backgroundColor: SKY.skyBot || SKY.skyMid }]} />
            <View style={[styles.featuredSun, { backgroundColor: SKY.sun }]} />
            <View style={styles.featuredEyebrow}>
              <Text style={styles.featuredEyebrowText}>Editor's pick · June</Text>
            </View>
          </View>
          <View style={styles.featuredBody}>
            <Text style={[Typography.largeTitle, { fontSize: 26, color: '#1a1a1a' }]}>{featured.name}<Text style={{ color: Colors.accent }}>.</Text></Text>
            <Text style={[Typography.subheadline, { marginTop: 6, color: Colors.textSecondary, fontStyle: 'italic' }]}>{featured.sub}</Text>
            {isProPack(featured) && (
              <View style={styles.plusBadge}>
                <Text style={styles.plusBadgeText}>Rituals+</Text>
              </View>
            )}
            <View style={styles.featuredActions}>
              <Touchable
                style={styles.switchBtn}
                onPress={() => void handleSwitch(featured)}
                accessibilityRole="button"
                accessibilityLabel={`Switch to ${featured.name}`}
                accessibilityState={{}}
              >
                <Text style={styles.switchBtnText}>Switch to this set</Text>
              </Touchable>
              <Touchable
                style={styles.previewBtn}
                onPress={() => setPreview(featured)}
                accessibilityRole="button"
                accessibilityLabel={`Preview ${featured.name}`}
                accessibilityState={{}}
              >
                <Text style={styles.previewBtnText}>Preview</Text>
              </Touchable>
            </View>
            <Text style={styles.switchNote}>
              Replaces {current.name} · kept so you can switch back
            </Text>
          </View>
        </View>

        {/* Filter chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRail}>
          {visibleFilters.map((f) => (
            <Touchable
              key={f.id}
              style={[styles.filterChip, activeFilter === f.id && styles.filterChipActive]}
              onPress={() => setActiveFilter(f.id)}
              accessibilityRole="button"
              accessibilityLabel={`${f.label} filter`}
              accessibilityState={{ selected: activeFilter === f.id }}
            >
              <Text style={[styles.filterChipText, activeFilter === f.id && styles.filterChipTextActive]}>{f.label}</Text>
            </Touchable>
          ))}
        </ScrollView>

        {/* Switch to another set — featured-list rows */}
        {grid.length > 0 && (
          <View style={styles.sectionHeader}>
            <Text style={[Typography.sectionEyebrow, { color: Colors.textMuted }]}>SWITCH TO ANOTHER SET</Text>
          </View>
        )}
        {grid.map((pack) => (
          <PackRow key={pack.id} pack={pack} onPreview={() => setPreview(pack)} accent={Colors.accent} />
        ))}

        <View style={{ height: 40 }} />
      </ScrollView>

      <PackPreviewSheet
        pack={preview}
        currentId={activePackId}
        accent={Colors.accent}
        onClose={() => setPreview(null)}
        onSwitch={(pack) => void handleSwitch(pack)}
      />

      <Modal
        visible={paywallVisible}
        animationType={getModalAnimationType(reducedMotion)}
        presentationStyle="fullScreen"
        onRequestClose={() => setPaywallVisible(false)}
      >
        <PaywallView
          visible={paywallVisible}
          trigger="add_on_locked"
          onDismiss={() => setPaywallVisible(false)}
        />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.cream },
  header: { paddingHorizontal: 24, paddingBottom: 14 },

  // Editor's Pick
  featuredCard: {
    marginHorizontal: 18, marginBottom: 14, borderRadius: Radius.lg, overflow: 'hidden',
    backgroundColor: '#fff', borderWidth: 0.5, borderColor: Colors.hairline,
  },
  featuredHero: { height: 130, position: 'relative', overflow: 'hidden' },
  featuredSky: { position: 'absolute', top: 0, left: 0, right: 0, bottom: '40%' },
  featuredSkyBot: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%' },
  featuredSun: { position: 'absolute', top: '40%', left: '15%', width: 36, height: 36, borderRadius: Radius.pill, opacity: 0.7 },
  featuredEyebrow: { position: 'absolute', top: 14, left: 14, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill, backgroundColor: 'rgba(255,255,255,0.6)' },
  featuredEyebrowText: { fontFamily: 'DM Sans', fontSize: 9, fontWeight: '700', letterSpacing: 2, textTransform: 'uppercase', color: Colors.textMuted },
  featuredBody: { padding: 18 },
  plusBadge: { alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.xs, backgroundColor: Colors.accent + '22' },
  plusBadgeText: { fontFamily: 'DM Sans', fontSize: 9, fontWeight: '700', letterSpacing: 1.5, textTransform: 'uppercase', color: Colors.accent },
  featuredActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  switchBtn: { flex: 1, minHeight: 44, paddingVertical: 10, paddingHorizontal: 12, borderRadius: Radius.pill, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  switchBtnText: { fontFamily: 'DM Sans', fontSize: 13.5, fontWeight: '700', color: '#fff', letterSpacing: 0.3, textAlign: 'center' },
  previewBtn: { minHeight: 44, paddingVertical: 10, paddingHorizontal: 16, borderRadius: Radius.pill, borderWidth: 1.5, borderColor: Colors.accent + '33', alignItems: 'center', justifyContent: 'center' },
  previewBtnText: { fontFamily: 'DM Sans', fontSize: 13.5, fontWeight: '600', color: Colors.accent, letterSpacing: 0.3 },
  switchNote: { marginTop: 12, fontSize: 11.5, fontStyle: 'italic', color: Colors.textMuted, textAlign: 'center' },

  // Filters
  filterRail: { paddingHorizontal: 18, paddingBottom: 10, gap: 8 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.pill, backgroundColor: 'rgba(255,255,255,0.6)', borderWidth: 0.5, borderColor: 'rgba(30,30,30,0.08)' },
  filterChipActive: { backgroundColor: '#1a1a1a', borderColor: '#1a1a1a' },
  filterChipText: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: '600', color: Colors.textTertiary },
  filterChipTextActive: { color: '#fff' },

  // Section
  sectionHeader: { paddingHorizontal: 22, paddingBottom: 10 },

});
