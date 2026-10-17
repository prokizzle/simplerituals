let tail: Promise<unknown> = Promise.resolve();

/**
 * Runs one reminder change at a time, preference read to schedule write (SIM-241).
 *
 * The scheduler already serialises its own calls, but that is not enough: a change reads the
 * preferences, then schedules from what it read. A window switch that read "nudges on" while the
 * master switch was turning them off would reschedule after the cancel, leaving reminders on with
 * nudges off. Every path that reads a reminder preference and then changes the schedule goes
 * through here: the master switch, the window switches and the launch sync. Same queue shape as
 * the scheduler's chain; a failed task never blocks the next.
 */
export function withReminderLock<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task);
  tail = run.catch(() => {});
  return run;
}
