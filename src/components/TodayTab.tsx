import React, { useState } from 'react';
import { Alert, View, ScrollView, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Spacing, Radius } from '../design-tokens/spacing';
import { TopBar } from './TopBar';
import { NextRitualHero } from './NextRitualHero';
import { WelcomeBackHero } from './WelcomeBackHero';
import { DaysSheet } from './DaysSheet';
import { AddRitualSheet } from './AddRitualSheet';
import { TierSection } from './TierSection';
import { EmptyRitualsState } from './EmptyRitualsState';
import { LockedWindowState } from './LockedWindowState';
import { FullDayPaywall } from './FullDayPaywall';
import type { PaywallTrigger } from '../revenuecat/purchaseFunnel';
import { Ritual, TIER_ORDER, TIMES, TimeOfDay } from '../data/rituals';
import { useRitualStore } from '../store/ritualStore';
import { todayListPaddingBottom } from './todayListPadding';
import { useTodayFeed } from '../hooks/useTodayFeed';
import { useRevenueCat } from '../revenuecat/provider';
import { isRevenueCatConfigured } from '../revenuecat/config';
import { isWindowUnlocked } from '../config/windowAccess';
import { useTodayTelemetry } from '../analytics/useTodayTelemetry';
import { isTabBarEnabled } from '../config/featureFlags';

interface TodayTabProps {
  // When set (single-page mode), the header's upper-left button opens Settings
  // instead of the calendar.
  onOpenSettings?: () => void;
}

export function TodayTab({ onOpenSettings }: TodayTabProps) {
  const {
    time,
    grouped,
    doneCount,
    totalCount,
    next,
    afterNext,
    welcomeBack,
    focus,
    timeSegment,
    setTimeSegment,
    insets,
    daysOpen, setDaysOpen,
    addOpen, setAddOpen,
    handleBegin,
    handleSkip,
  } = useTodayFeed();

  const addRitual = useRitualStore((s) => s.addRitual);
  const deleteRitual = useRitualStore((s) => s.deleteRitual);
  const toggleRitual = useRitualStore((s) => s.toggleRitual);
  const syncFailed = useRitualStore((s) => s.completionSyncError !== null);
  const updateRitual = useRitualStore((s) => s.updateRitual);
  const { isPro } = useRevenueCat();
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [paywallTrigger, setPaywallTrigger] = useState<PaywallTrigger>('locked_window');
  const [selectedRitual, setSelectedRitual] = useState<Ritual | null>(null);
  const unlocked = isWindowUnlocked(timeSegment, isPro, isRevenueCatConfigured);
  useTodayTelemetry(timeSegment, unlocked);
  const availableWindows = (['morning', 'afternoon', 'evening'] as TimeOfDay[])
    .filter((window) => isWindowUnlocked(window, isPro, isRevenueCatConfigured));
  // Nothing counted (empty, or only parked rituals) is the empty state, not "all done" (SIM-238).
  const hasCounted = totalCount > 0;
  const openPaywall = (trigger: PaywallTrigger) => {
    setPaywallTrigger(trigger);
    setPaywallOpen(true);
  };
  const openAdd = () => unlocked ? setAddOpen(true) : openPaywall('add_on_locked');
  const closeEditor = () => {
    setAddOpen(false);
    setSelectedRitual(null);
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: todayListPaddingBottom(insets, syncFailed) }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ height: insets.top + 10 }} />
        <TopBar
          timeSegment={timeSegment}
          onSegmentChange={setTimeSegment}
          onCalendar={() => setDaysOpen(true)}
          onSettings={onOpenSettings}
          onAdd={openAdd}
          isPro={isPro}
          rcConfigured={isRevenueCatConfigured}
        />

        {!unlocked ? (
          <>
            <LockedWindowState
              windowLabel={TIMES[timeSegment].label}
              windowCopy={TIMES[timeSegment].copy}
              onUnlock={() => openPaywall('locked_window')}
            />
            <View style={isTabBarEnabled ? styles.bottomClearance : styles.bottomClearanceFlat} />
          </>
        ) : (
          <>
            {hasCounted && (
              <View style={styles.heroWrapper}>
                {welcomeBack && focus ? (
                  <WelcomeBackHero time={time} ritual={focus} onBegin={handleBegin} />
                ) : (
                  <NextRitualHero
                    time={time}
                    done={doneCount}
                    total={totalCount}
                    nextRitual={next}
                    afterNext={afterNext}
                    onBegin={handleBegin}
                    onSkip={handleSkip}
                  />
                )}
              </View>
            )}

            <View style={styles.listSurface}>
              <View style={styles.listSurfaceHairline} />
              {!hasCounted && (
                <EmptyRitualsState segmentLabel={TIMES[timeSegment].label} onAdd={openAdd} />
              )}
              {TIER_ORDER.map((tierKey) => {
                const items = grouped[tierKey];
                if (!items?.length) return null;
                return (
                  <TierSection
                    key={tierKey}
                    tier={tierKey}
                    items={items}
                    onToggle={toggleRitual}
                    onOpenDetail={setSelectedRitual}
                    showCount={!welcomeBack}
                  />
                );
              })}
              {/* Clears the floating tab bar; collapses when there's no bar. */}
              <View style={isTabBarEnabled ? styles.bottomClearance : styles.bottomClearanceFlat} />
            </View>
          </>
        )}
      </ScrollView>

      <DaysSheet visible={daysOpen} onClose={() => setDaysOpen(false)} />
      <AddRitualSheet
        visible={addOpen || !!selectedRitual}
        ritual={selectedRitual}
        initialWindow={timeSegment}
        availableWindows={availableWindows}
        onClose={closeEditor}
        onSave={async ({ name, tier, time: t, window }) => {
          if (selectedRitual) {
            const saved = await updateRitual(
              selectedRitual.id,
              { n: name, t, tier },
              window,
            );
            if (!saved) {
              Alert.alert(
                'Could not save changes',
                'Please check your connection and try again.',
              );
            }
            return saved;
          } else {
            const saved = await addRitual({ n: name, sub: '', t, tier, done: false }, window);
            if (!saved) {
              Alert.alert('Could not save ritual', 'Please check your connection and try again.');
            }
            return saved;
          }
        }}
        onDelete={selectedRitual ? async () => {
          const deleted = await deleteRitual(selectedRitual.id);
          if (!deleted) {
            Alert.alert(
              'Could not delete ritual',
              'Please check your connection and try again.',
            );
          }
          return deleted;
        } : undefined}
      />

      <FullDayPaywall visible={paywallOpen} trigger={paywallTrigger} onDismiss={() => setPaywallOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  heroWrapper: { paddingHorizontal: Spacing.lg },
  listSurface: {
    paddingTop: 22,
    paddingHorizontal: Spacing.lg,
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radius.feedListSurfaceTop,
    borderTopRightRadius: Radius.feedListSurfaceTop,
  },
  listSurfaceHairline: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(30,30,30,0.05)', marginBottom: 4 },
  bottomClearance: { height: 140 },
  bottomClearanceFlat: { height: 40 },
});
