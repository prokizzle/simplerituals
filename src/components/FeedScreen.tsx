import React, { useState, useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { TabBar } from './TabBar';
import { TabId } from './tabs';
import { TodayTab } from './TodayTab';
import { StatsView } from './StatsView';
import { PacksView } from './PacksView';
import { SettingsView } from './SettingsView';
import { isPacksEnabled, isStatsEnabled, isTabBarEnabled } from '../config/featureFlags';
import { useAndroidBackToToday } from '../hooks/useAndroidBackToToday';
import { CompletionSyncBanner } from './CompletionSyncBanner';

export function FeedScreen() {
  const [activeTab, setActiveTab] = useState<TabId>('today');
  const goToday = useCallback(() => setActiveTab('today'), []);

  // Android hardware back returns to Today from any other screen (no nav stack
  // exists — screens switch via local state), matching the on-screen back.
  useAndroidBackToToday(activeTab === 'today', goToday);

  // Single-page mode (tab bar disabled): Today's header opens Settings and
  // Settings shows a back affordance. In tab mode both are undefined and the
  // tab bar drives navigation instead.
  return (
    <View style={styles.root}>
      {activeTab === 'today' && (
        <TodayTab onOpenSettings={isTabBarEnabled ? undefined : () => setActiveTab('you')} />
      )}
      {activeTab === 'stats' && isStatsEnabled && <StatsView />}
      {activeTab === 'packs' && isPacksEnabled && <PacksView />}
      {activeTab === 'you' && (
        <SettingsView onBack={isTabBarEnabled ? undefined : goToday} />
      )}

      {isTabBarEnabled && <TabBar selection={activeTab} onSelect={setActiveTab} />}
      <CompletionSyncBanner />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.cream },
});
