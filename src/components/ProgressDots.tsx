import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Radius } from '../design-tokens/spacing';

interface ProgressDotsProps {
  total: number;
  done: number;
}

export function ProgressDots({ total, done }: ProgressDotsProps) {
  const dots = Array.from({ length: Math.max(total, 1) });
  const accent = Colors.accent;
  return (
    <View style={styles.dotRow}>
      {dots.map((_, i) => {
        const filled = i < done;
        const isCurrent = i === done;
        return (
          <View
            key={i}
            style={[
              styles.dot,
              {
                backgroundColor: filled
                  ? accent
                  : isCurrent
                    ? accent + '55'
                    : 'rgba(30,30,30,0.08)',
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  dotRow: { flexDirection: 'row', gap: 4, marginBottom: 26 },
  dot: { flex: 1, height: 3, borderRadius: Radius.pill },
});
