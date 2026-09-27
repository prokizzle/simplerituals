import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { TabId, buildTabs } from './tabs';
import { isPacksEnabled, isStatsEnabled } from '../config/featureFlags';
import { Feather } from '@expo/vector-icons';

// Tabs visible in this build, gated by feature flags. Today/You always present.
const TABS = buildTabs({ packs: isPacksEnabled, stats: isStatsEnabled });

interface TabBarProps {
  selection: TabId;
  onSelect: (id: TabId) => void;
}

export function TabBar({ selection, onSelect }: TabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.wrapper, { bottom: insets.bottom + 10 }]}>
      <View style={styles.container}>
        {TABS.map((tab) => {
          const active = selection === tab.id;
          return (
            <TouchableOpacity
              key={tab.id}
              style={[styles.tab, active && styles.tabActive]}
              onPress={() => onSelect(tab.id)}
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityLabel={`${tab.label} tab`}
              accessibilityState={{ selected: active }}
            >
              {/* Colour comes from the prop only. vector-icons renders
                    style={[{fontSize: size, color}, style]}, so a `color` in a passed
                    style silently overrides the prop. The active tab sits on an
                    accent background, so its icon is white, matching the label. */}
                <Feather
                  name={tab.icon}
                  size={18}
                  color={active ? Colors.white : Colors.textTertiary}
                />
              <Text style={[Typography.tabBarLabel, { color: active ? Colors.white : Colors.textSecondary }]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 40,
  },
  container: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 6,
    backgroundColor: 'rgba(255,253,250,0.72)',
    shadowColor: 'rgba(30,30,30,0.08)',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 12,
    elevation: 8,
    borderWidth: 0.5,
    borderColor: Colors.tabBarBorder,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 10,
    borderRadius: 999,
  },
  tabActive: {
    backgroundColor: Colors.accent,
  },
});
