import React from 'react';
import { Feather } from '@expo/vector-icons';
import { TIMES, type TimeOfDay } from '../../data/rituals';
import { useWindowReminders } from '../../notifications/useWindowReminders';
import { Row } from './Row';

const ICONS: Record<TimeOfDay, React.ComponentProps<typeof Feather>['name']> = {
  morning: 'sunrise',
  afternoon: 'sun',
  evening: 'moon',
};
const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

/** One reminder switch per part of the day (SIM-241); a locked part shows as locked, no switch. */
export function WindowReminderRows() {
  const { enabled, loaded, unlocked, toggleWindow } = useWindowReminders();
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
            disabled={!loaded}
            onToggle={() => { void toggleWindow(window); }}
            isLast={isLast}
          />
        ) : (
          <Row key={window} icon={ICONS[window]} title={title} badge="LOCKED" isLast={isLast} />
        );
      })}
    </>
  );
}
