import React, { useEffect, useRef } from 'react';
import { View, Text, ScrollView, Animated, StyleSheet, Dimensions } from 'react-native';
import { Touchable } from './Touchable';
import { isProPack } from '../config/windowAccess';
import { Colors } from '../design-tokens/colors';
import { HitTarget, Radius } from '../design-tokens/spacing';
import { Typography } from '../design-tokens/typography';
import { Pack, PACK_RITUALS } from '../data/packs';
import { TIMES, TIERS, Tier } from '../data/rituals';
import { PackPreviewFooter } from './PackPreviewFooter';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface PackPreviewSheetProps {
  pack: Pack | null;
  currentId: string | null;
  accent: string;
  onClose: () => void;
  onSwitch: (pack: Pack) => void;
}

export function PackPreviewSheet({ pack, currentId, accent, onClose, onSwitch }: PackPreviewSheetProps) {
  const { height: windowHeight } = Dimensions.get('window');
  const translateY = useRef(new Animated.Value(windowHeight)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const [render, setRender] = React.useState<Pack | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      if (pack) {
        translateY.setValue(0);
        opacity.setValue(1);
        setRender(pack);
      } else {
        translateY.setValue(windowHeight);
        opacity.setValue(0);
        setRender(null);
      }
      return;
    }

    if (pack) {
      setRender(pack);
      Animated.parallel([
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, damping: 28, stiffness: 300 }),
        Animated.timing(opacity, { toValue: 1, duration: 280, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translateY, { toValue: windowHeight, duration: 280, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 280, useNativeDriver: true }),
      ]).start(() => setRender(null));
    }
  }, [opacity, pack, reducedMotion, translateY, windowHeight]);

  const p = reducedMotion ? pack : pack || render;
  if (!p) return null;

  const SKY = TIMES[p.tone];
  const rituals = PACK_RITUALS[p.id] || [];
  const isCurrent = currentId === p.id;
  const tierCounts = (['must', 'should', 'could'] as Tier[]).map((tier) => ({
    tier,
    count: rituals.filter((r) => r.tier === tier).length,
  })).filter((c) => c.count > 0);
  const Scrim = reducedMotion ? View : Animated.View;
  const Sheet = reducedMotion ? View : Animated.View;
  const scrimMotionStyle = reducedMotion ? undefined : { opacity };
  const sheetMotionStyle = reducedMotion ? undefined : { transform: [{ translateY }] };

  return (
    <View style={styles.container} pointerEvents={pack ? 'auto' : 'none'}>
      <Scrim style={[styles.scrim, scrimMotionStyle]}>
        <Touchable
          style={{ flex: 1 }}
          onPress={onClose}
          feedback="none"
          accessibilityRole="button"
          accessibilityLabel="Dismiss pack preview"
          accessibilityState={{}}
        >
          {null}
        </Touchable>
      </Scrim>

      <Sheet style={[styles.sheet, sheetMotionStyle]}>
        {/* Scenic header */}
        <View style={[styles.header, { backgroundColor: `${SKY.skyTop}88` }]}>
          <View style={[styles.headerSky, { backgroundColor: SKY.skyMid }]} />
          <View style={[styles.headerSkyBot, { backgroundColor: SKY.skyBot || SKY.skyMid }]} />
          <View style={[styles.headerSun, { backgroundColor: SKY.sun }]} />
          <View style={styles.grabber} />

          {isCurrent && (
            <View style={[styles.currentBadge, { backgroundColor: accent }]}>
              <View style={styles.currentBadgeDot} />
              <Text style={styles.currentBadgeText}>Current</Text>
            </View>
          )}

          <Touchable
            onPress={onClose}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel="Close pack preview"
            accessibilityState={{}}
          >
            <Text style={styles.closeBtnText}>✕</Text>
          </Touchable>
        </View>

        {/* Body */}
        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          <View style={styles.meta}>
            <Text style={[Typography.sectionEyebrow, { color: Colors.textMuted }]}>RITUAL SET</Text>
            {isProPack(p) && (
              <View style={styles.plusBadge}>
                <Text style={styles.plusBadgeText}>Plus</Text>
              </View>
            )}
            <Text style={[Typography.largeTitle, { fontSize: 32, color: '#1a1a1a', marginTop: 4 }]}>{p.name}<Text style={{ color: accent }}>.</Text></Text>
            <Text style={[Typography.subheadline, { marginTop: 8, color: Colors.textSecondary, fontStyle: 'italic' }]}>{p.sub}</Text>

            <View style={styles.metaDetails}>
              <View style={styles.authorRow}>
                <View style={[styles.authorAvatar, { backgroundColor: accent + '22' }]}>
                  <Text style={{ fontSize: 12, color: accent, fontFamily: Typography.largeTitle?.fontFamily }}>{p.by[0]}</Text>
                </View>
                <Text style={[Typography.caption, { color: Colors.textMuted }]}>by <Text style={{ color: '#1a1a1a', fontWeight: '600' }}>{p.by}</Text></Text>
              </View>
              <View style={styles.metaSep} />
              <Text style={[Typography.caption, { color: Colors.textMuted, fontWeight: '600' }]}>{rituals.length} rituals</Text>
              {tierCounts.length > 0 && (
                <>
                  <View style={styles.metaSep} />
                  <View style={styles.tierTally}>
                    {tierCounts.map((c) => (
                      <Text key={c.tier} style={[Typography.caption, { color: Colors.textMuted, fontWeight: '600' }]}>
                        <Text style={{ fontFamily: Typography.largeTitle?.fontFamily, fontSize: 13, color: accent }}>{TIERS[c.tier].mark}</Text> {c.count}
                      </Text>
                    ))}
                  </View>
                </>
              )}
            </View>
          </View>

          {/* Ritual list */}
          <View style={styles.listSection}>
            <Text style={[Typography.sectionEyebrow, { color: Colors.textMuted, marginBottom: 6, paddingHorizontal: 2 }]}>WHAT'S INSIDE</Text>
            <View style={styles.listCard}>
              {rituals.map((r, i) => (
                <View key={i} style={[styles.listRow, i < rituals.length - 1 && styles.listRowBorder]}>
                  <View style={styles.listCheck} />
                  <Text style={[styles.listMark, { color: accent }]}>{TIERS[r.tier].mark}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[Typography.title2, { fontSize: 14.5, color: '#1a1a1a', fontWeight: '500' }]}>{r.n}</Text>
                    {r.sub ? <Text style={[Typography.caption, { color: Colors.textMuted, fontStyle: 'italic', marginTop: 1 }]}>{r.sub}</Text> : null}
                  </View>
                  <Text style={[Typography.caption, { color: Colors.textMuted, fontWeight: '600', fontVariant: ['tabular-nums'] }]}>{r.t}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.editNote}>You can edit every ritual, time, and mark after switching.</Text>
          </View>

          <View style={{ height: 120 }} />
        </ScrollView>

        {/* Footer CTA */}
        <PackPreviewFooter
          accent={accent}
          isCurrent={isCurrent}
          packName={p.name}
          onSwitch={() => onSwitch(p)}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { position: 'absolute', inset: 0, zIndex: 70 },
  scrim: { position: 'absolute', inset: 0, backgroundColor: 'rgba(20,20,20,0.32)' },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, height: '90%',
    backgroundColor: '#faf7f2', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl,
    overflow: 'hidden',
  },
  header: { height: 160, position: 'relative', overflow: 'hidden' },
  headerSky: { position: 'absolute', top: 0, left: 0, right: 0, bottom: '40%' },
  headerSkyBot: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%' },
  headerSun: { position: 'absolute', top: '45%', left: '20%', width: 40, height: 40, borderRadius: Radius.pill, opacity: 0.55 },
  grabber: { position: 'absolute', top: 10, alignSelf: 'center', left: '50%', marginLeft: -18, width: 36, height: 5, borderRadius: Radius.pill, backgroundColor: 'rgba(30,30,30,0.22)' },
  currentBadge: { position: 'absolute', top: 18, left: 16, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.pill },
  currentBadgeDot: { width: 5, height: 5, borderRadius: Radius.pill, backgroundColor: '#fff' },
  currentBadgeText: { fontFamily: 'DM Sans', fontSize: 9, fontWeight: '700', color: '#fff', letterSpacing: 2, textTransform: 'uppercase' },
  closeBtn: { position: 'absolute', top: 16, right: 16, width: HitTarget.min, height: HitTarget.min, borderRadius: HitTarget.min / 2, backgroundColor: 'rgba(255,255,255,0.7)', alignItems: 'center', justifyContent: 'center' },
  closeBtnText: { fontSize: 14, color: Colors.textSecondary, fontWeight: '700' },
  body: { flex: 1 },
  meta: { padding: 18 },
  plusBadge: { position: 'absolute', top: 0, right: 0, paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs, backgroundColor: Colors.accent + '14' },
  plusBadgeText: { fontFamily: 'DM Sans', fontSize: 9, fontWeight: '700', letterSpacing: 2, textTransform: 'uppercase', color: Colors.accent },
  metaDetails: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, flexWrap: 'wrap' },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  authorAvatar: { width: 24, height: 24, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  metaSep: { width: 1, height: 14, backgroundColor: 'rgba(30,30,30,0.12)' },
  tierTally: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  listSection: { paddingHorizontal: 18 },
  listCard: { backgroundColor: '#fff', borderRadius: Radius.md, borderWidth: 0.5, borderColor: 'rgba(30,30,30,0.06)', paddingHorizontal: 18, paddingVertical: 4 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 13 },
  listRowBorder: { borderBottomWidth: 1, borderBottomColor: 'rgba(30,30,30,0.06)' },
  listCheck: { width: 24, height: 24, borderRadius: Radius.pill, borderWidth: 1.75, borderColor: 'rgba(30,30,30,0.18)' },
  listMark: { fontSize: 15, width: 14, textAlign: 'center' },
  editNote: { fontSize: 12, color: Colors.textMuted, fontStyle: 'italic', textAlign: 'center', marginTop: 14, lineHeight: 18 },
});
