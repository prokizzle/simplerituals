import { useState, useCallback } from 'react';
import { Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRitualStore } from '../store/ritualStore';
import { TIMES } from '../data/rituals';
import { selectTodayFeedData } from '../store/feedSelectors';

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
    time,
    list,
    grouped,
    doneCount,
    totalCount,
    next,
    afterNext,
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
