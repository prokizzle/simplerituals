import React, { useState } from 'react';
import { SectionGroup } from './SectionGroup';
import { Row } from './Row';
import { DaysSheet } from '../DaysSheet';

/**
 * "Your days" calendar entry for the Settings screen. Owns the sheet's open
 * state so the day-history calendar stays reachable when the Today-header
 * calendar icon is replaced by Settings in single-page mode. Renders the same
 * DaysSheet the Today header opens in tab mode.
 */
export function SettingsDaysRow() {
  const [daysOpen, setDaysOpen] = useState(false);
  return (
    <>
      <SectionGroup header="History">
        <Row icon="calendar" title="Your days" onPress={() => setDaysOpen(true)} isLast />
      </SectionGroup>
      <DaysSheet visible={daysOpen} onClose={() => setDaysOpen(false)} />
    </>
  );
}
