import { useState, useCallback, useMemo } from 'react';
import { Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRitualStore } from '../store/ritualStore';
import { TIMES } from '../data/rituals';
import { selectTodayFeedData } from '../store/feedSelectors';
import { getTodayId } from '../utils/ritualUtils';
import { isWelcomeBack, pickWelcomeFocus } from '../store/welcomeBack';
import { track } from '../analytics/analytics';

export function useTodayFeed() {
  const { list, grouped, doneCount, totalCount, next, afterNext } =
    useRitualStore(selectTodayFeedData);
  const timeSegment = useRitualStore((s) => s.timeSegment);
  const setTimeSegment = useRitualStore((s) => s.setTimeSegment);
  const toggleRitual = useRitualStore((s) => s.toggleRitual);
  const postponeRitual = useRitualStore((s) => s.postponeRitual);
  const completions = useRitualStore((s) => s.completions);
  const [daysOpen, setDaysOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const insets = useSafeAreaInsets();

  const time = TIMES[timeSegment];

  // SIM-188: derived on every render from the completion history; nothing is stored.
  // It needs something to focus, so an empty or finished window keeps the normal hero.
  const welcomeFocus = useMemo(() => pickWelcomeFocus(list), [list]);
  const todayId = getTodayId();
  const welcomeBack = useMemo(
    () => welcomeFocus !== undefined && isWelcomeBack(completions, todayId),
    [welcomeFocus, completions, todayId],
  );
  const focus = welcomeBack ? welcomeFocus : next;

  const handleBegin = useCallback(() => {
    if (focus) toggleRitual(focus.id);
  }, [focus, toggleRitual]);

  const handleSkip = useCallback(async () => {
    // The tap on the hero's Skip; `ritual_postponed` follows from the store once the order saves.
    if (next) track('ritual_skipped', { window: timeSegment, tier: next.tier });
    if (next && !await postponeRitual(next.id)) {
      Alert.alert('Could not postpone ritual', 'Please check your connection and try again.');
    }
  }, [next, postponeRitual, timeSegment]);

  return {
    time,
    list,
    grouped,
    doneCount,
    totalCount,
    next,
    afterNext,
    welcomeBack,
    focus,
    timeSegment,
    setTimeSegment,
    insets,
    daysOpen,
    setDaysOpen,
    addOpen,
    setAddOpen,
    handleBegin,
    handleSkip,
  };
}
