import { createSelector } from 'reselect';
import type { RitualState } from './ritualStore';
import { groupRitualsByTier, countDone, countTotal, findNext } from './ritualSelectors';
import type { Ritual } from '../data/rituals';

const selectRituals = (state: RitualState) => state.rituals;
const selectTimeSegment = (state: RitualState) => state.timeSegment;

export const selectTodayFeedData = createSelector(
  [selectRituals, selectTimeSegment],
  (rituals, timeSegment) => {
    const list: Ritual[] = rituals[timeSegment];
    const next = findNext(list);
    const afterNext = next
      ? list.find((r) => !r.done && r.tier !== 'wont' && r.id !== next.id)
      : undefined;
    return {
      list,
      grouped: groupRitualsByTier(list),
      doneCount: countDone(list),
      totalCount: countTotal(list),
      next,
      afterNext,
    };
  },
);
