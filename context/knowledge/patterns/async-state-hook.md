# Pattern: Hooks that own screen state, busy state, and effect-following toggles

## Description

Screen logic is gathered into one hook returning a flat object the screen destructures in a single
statement.

Async save/delete actions live in a hook owning a single operation state from which busy and
validity are derived — running the confirmation, awaiting the caller's handler, and closing only on
a non-`false` result.

A toggle that touches OS state advances only after the underlying operation resolves, guarded by an
interaction ref and an in-flight ref.

The hook is also the seam component tests mock.

## When to Use

- Any screen that would otherwise carry more than a handful of state and callback lines.
- Any destructive or persisting action with a busy state, validation gate, confirmation step, or a
  failure that must keep the surface open.
- Any switch backed by an operation that can fail or be denied.

Do **not** use optimistic-with-rollback for the last one: the failure window includes a modal
permission dialog that can sit open for seconds, during which an optimistic switch is actively
lying.

## Pattern

**Screen hook** — selectors, local state and handlers in, one flat plain object out (not a class,
not a context). Store reads go through a memoized selector rather than being recomputed.

**Action hook** — one `useState` holding *which* operation is running (not a boolean per operation,
so two can never both be true), derive `busy`, validate into a `canX` boolean, wrap the handler in
try/finally so busy always clears, and close only `if (result !== false)` so non-persisting callers
keep a simple void signature.

**Toggle** — an `interacted` ref so a slow mount-read never overwrites a user tap, an `inFlight` ref
returning early and cleared in `finally`, perform-then-set on both directions, and every failure
branch both reverting the displayed state and surfacing a message.

## Example

```typescript
// src/hooks/useTodayFeed.ts — one flat object, one destructure at the screen
export function useTodayFeed() {
  const { list, grouped, doneCount, totalCount, next, afterNext } =
    useRitualStore(selectTodayFeedData);
  const { timeSegment, setTimeSegment, toggleRitual, postponeRitual } =
    useRitualStore();
  const [daysOpen, setDaysOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const insets = useSafeAreaInsets();

  const time = TIMES[timeSegment];

  const handleBegin = useCallback(() => {
    if (next) toggleRitual(next.id);
  }, [next, toggleRitual]);

  const handleSkip = useCallback(async () => {
    if (next && !await postponeRitual(next.id)) {
      Alert.alert('Could not postpone ritual', 'Please check your connection and try again.');
    }
  }, [next, postponeRitual]);

  return {
    time, list, grouped, doneCount, totalCount, next, afterNext,
    timeSegment, setTimeSegment, insets,
    daysOpen, setDaysOpen, addOpen, setAddOpen, handleBegin, handleSkip,
  };
}

// src/hooks/useRitualEditorActions.ts — one operation state, close on !== false
  const [operation, setOperation] = useState<'save' | 'delete' | null>(null);
  const busy = operation !== null;
  const canSave = !!value.name.trim() && validRitualTime(value.time) && !busy;

  const handleSave = async () => {
    if (!canSave) return;
    setOperation('save');
    try {
      const saved = await onSave({
        ...value,
        name: value.name.trim(),
        time: value.time,
      });
      if (saved !== false) onClose();
    } finally {
      setOperation(null);
    }
  };

// src/notifications/useNudgesToggle.ts — state follows the effect
  const [nudges, setNudges] = useState(false);
  // Guards against a slow mount-read overwriting a toggle the user already made.
  const interacted = useRef(false);
  // Guards against overlapping runs from rapid taps (stale `nudges` captures).
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    getNotificationsEnabled().then((v) => {
      if (active && !interacted.current) setNudges(v);
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleNudges = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    interacted.current = true;
    try {
    if (nudges) {
      // Cancel first; only mark off once it succeeds, so the toggle never claims
      // reminders are off while the OS still has them scheduled.
      try {
        await cancelAllReminders();
        setNudges(false);
        await setNotificationsEnabled(false);
      } catch {
        Alert.alert('Couldn’t turn off reminders', 'Please try again.');
      }
      return;
    }
    const granted = await ensureNotificationPermission();
    if (!granted) {
      Alert.alert(
        'Notifications are off',
        'Enable notifications for SimpleRituals in your device settings to get gentle nudges.',
      );
      return;
    }
    // Only mark enabled once scheduling actually succeeds, so the toggle never
    // claims reminders are on while none are scheduled.
    try {
      await rescheduleWindowReminders(await getEnabledWindows());
      setNudges(true);
      await setNotificationsEnabled(true);
    } catch {
      setNudges(false);
      await setNotificationsEnabled(false);
      Alert.alert('Couldn’t enable reminders', 'Please try again.');
    }
    } finally {
      inFlight.current = false;
    }
  }, [nudges]);
```

## Files Using This Pattern

- `src/hooks/useTodayFeed.ts` — the canonical screen hook; one memoized selector plus local sheet
  state, returned flat.
- `src/hooks/useRitualEditorActions.ts` — the single-operation-state action hook, with the
  `!== false` close rule and the confirmation dialog for delete.
- `src/components/settings/useSettingsActions.ts` — settings rows' handlers gathered out of the
  view, each guarded link opener included.
- `src/components/settings/useDeleteData.ts` — the same shape for the destructive flow, adding a
  re-entrancy ref.
- `src/notifications/useNudgesToggle.ts` — the effect-following toggle with both refs.
- `src/hooks/useAndroidBack.ts` — behavioural hook with no render output (a `BackHandler`
  subscription), tested with `renderHook`; `src/hooks/useAndroidBackToToday.ts` is its
  feed-shell wrapper.
- `src/store/feedSelectors.ts` — the memoized `createSelector` the screen hook reads through.
- `src/components/TodayTab.tsx` — destructures the screen hook in a single statement.
- `src/components/AddRitualSheet.tsx` — consumes the editor action hook's `busy` / `canSave`.
- `src/components/SettingsView.tsx` — consumes the settings and deletion hooks side by side.

## Related

- [A hard 200-line file cap, one component per file, and growth behind hooks](../../decisions/019-eslint-size-limits-and-extraction.md)
- [Reminders are on-device only, replaced wholesale, with a switch that reports the OS state](../../decisions/013-on-device-reminders.md)
- [Optimistic store state with merge-aware rollback, and derived reads through memoized selectors](../../decisions/004-optimistic-store-state-and-derived-reads.md)
- [Create, edit, move and delete rituals](../../intent/feature-personal-ritual-editor.md)
- [Gentle nudges](../../intent/feature-gentle-reminders.md)
- [The day's ritual feed](../../intent/feature-daily-ritual-feed.md)
- [Quiet settings, legal and support](../../intent/feature-quiet-settings-and-support.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
