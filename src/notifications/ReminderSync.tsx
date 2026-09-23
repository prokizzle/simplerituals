import { useReminderSync } from './useReminderSync';

/**
 * Renders nothing; exists so `useReminderSync` runs inside `RevenueCatProvider`,
 * where entitlement is readable. See the hook for why that placement matters.
 */
export function ReminderSync(): null {
  useReminderSync();
  return null;
}
