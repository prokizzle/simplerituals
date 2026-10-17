import { createSelector } from 'reselect';
import type { RitualState } from './ritualStore';
import { groupRitualsByTier, countDone, countTotal, findAfterNext, findNext, orderForFeed } from './ritualSelectors';
import type { Ritual } from '../data/rituals';

const selectRituals = (state: RitualState) => state.rituals;
const selectTimeSegment = (state: RitualState) => state.timeSegment;

export const selectTodayFeedData = createSelector(
  [selectRituals, selectTimeSegment],
  (rituals, timeSegment) => {
    const list: Ritual[] = rituals[timeSegment];
    return {
      list,
      grouped: groupRitualsByTier(orderForFeed(list)),
      doneCount: countDone(list),
      totalCount: countTotal(list),
      next: findNext(list),
      afterNext: findAfterNext(list),
    };
  },
);
