import React, { useState, useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { TabBar } from './TabBar';
import { TabId } from './tabs';
import { TodayTab } from './TodayTab';
import { StatsView } from './StatsView';
import { PacksView } from './PacksView';
import { SettingsView } from './SettingsView';
import { SettingsSheet } from './SettingsSheet';
import { isPacksEnabled, isStatsEnabled, isTabBarEnabled } from '../config/featureFlags';
import { useAndroidBackToToday } from '../hooks/useAndroidBackToToday';
import { CompletionSyncBanner } from './CompletionSyncBanner';
import { TAB_SCREENS, useScreenViewTelemetry } from '../analytics/useScreenViewTelemetry';

export function FeedScreen() {
  const [activeTab, setActiveTab] = useState<TabId>('today');
  const goToday = useCallback(() => setActiveTab('today'), []);

  // Android hardware back returns to Today from any other screen (no nav stack
  // exists — screens switch via local state), matching the on-screen back. A visible
  // sheet takes Back first through its own onRequestClose.
  useAndroidBackToToday(activeTab === 'today', goToday);
  // Which screens people visit (decision 035).
  useScreenViewTelemetry(TAB_SCREENS[activeTab]);

  // Single-page mode (tab bar disabled): Today's header opens Settings, which is a
  // page sheet over Today so iOS has a dismiss gesture and Android Back lands on it;
  // Today stays mounted beneath. In tab mode Settings is a sibling screen and the
  // tab bar drives navigation instead.
  const settingsAsSheet = !isTabBarEnabled;
  return (
    <View style={styles.root}>
      {(activeTab === 'today' || (settingsAsSheet && activeTab === 'you')) && (
        <TodayTab onOpenSettings={settingsAsSheet ? () => setActiveTab('you') : undefined} />
      )}
      {activeTab === 'stats' && isStatsEnabled && <StatsView />}
      {activeTab === 'packs' && isPacksEnabled && <PacksView />}
      {activeTab === 'you' && !settingsAsSheet && <SettingsView />}
      {settingsAsSheet && <SettingsSheet visible={activeTab === 'you'} onClose={goToday} />}

      {isTabBarEnabled && <TabBar selection={activeTab} onSelect={setActiveTab} />}
      <CompletionSyncBanner />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.cream },
});
