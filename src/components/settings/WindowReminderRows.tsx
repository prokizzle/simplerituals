import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { TIMES, type TimeOfDay } from '../../data/rituals';
import { useWindowReminders } from '../../notifications/useWindowReminders';
import { Colors } from '../../design-tokens/colors';
import { Typography } from '../../design-tokens/typography';
import { Row } from './Row';

const ICONS: Record<TimeOfDay, React.ComponentProps<typeof Feather>['name']> = {
  morning: 'sunrise',
  afternoon: 'sun',
  evening: 'moon',
};
const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

interface WindowReminderRowsProps {
  /** The master switch. While off, nothing is scheduled, so the rows take no tap and say so. */
  nudgesOn: boolean;
  /** False until the master switch has read its saved value; until then `nudgesOn` is a
   *  placeholder, so the rows say nothing and take no tap. */
  nudgesLoaded: boolean;
}

/**
 * One reminder switch per part of the day (SIM-241); a locked part shows as locked, no switch.
 * The switches show the saved choice, which is honoured once gentle nudges are on; until then
 * they are disabled and captioned, so three green switches never claim a schedule that does not
 * exist (goodparts-hx1).
 */
export function WindowReminderRows({ nudgesOn, nudgesLoaded }: WindowReminderRowsProps) {
  const { enabled, loaded, unlocked, toggleWindow } = useWindowReminders();
  const nudgesOff = nudgesLoaded && !nudgesOn;
  return (
    <>
      {WINDOWS.map((window, index) => {
        const title = `${TIMES[window].label} reminder`;
        const isLast = index === WINDOWS.length - 1;
        return unlocked[window] ? (
          <Row
            key={window}
            icon={ICONS[window]}
            title={title}
            toggle={enabled[window]}
            disabled={!loaded || !nudgesLoaded || !nudgesOn}
            onToggle={() => { void toggleWindow(window); }}
            isLast={isLast}
          />
        ) : (
          <Row key={window} icon={ICONS[window]} title={title} badge="LOCKED" isLast={isLast} />
        );
      })}
      {nudgesOff && (
        <Text style={styles.caption}>These apply once Gentle nudges is on.</Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  caption: { ...Typography.caption, color: Colors.textMuted, paddingBottom: 14 },
});
