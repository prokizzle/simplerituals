import type { Pack } from '../data/packs';
import type { Ritual, TimeOfDay } from '../data/rituals';
import type { CompletionStatus } from '../utils/dateUtils';

export type RitualChanges = Partial<Pick<Ritual, 'n' | 'sub' | 't' | 'tier'>>;

export interface RitualState {
  uid: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  rituals: Record<TimeOfDay, Ritual[]>;
  completions: Record<string, CompletionStatus>;
  todayCompleted: Record<TimeOfDay, string[]>;
  timeSegment: TimeOfDay;
  activePackId: string | null;
  completionSyncError: TimeOfDay | null;
  isSwitching: boolean;
  /** Day id the loaded completion overlay describes; null until first load. */
  completionsDay: string | null;
  error: string | null;
  initialize: () => Promise<void>;
  setTimeSegment: (segment: TimeOfDay) => void;
  /** Resolves true only when the pack is known to have been written. */
  switchToPack: (pack: Pack) => Promise<boolean>;
  /** Drop a stale per-day overlay when local midnight has passed. */
  rolloverIfNewDay: () => boolean;
  toggleRitual: (id: string) => void;
  postponeRitual: (id: string) => Promise<boolean>;
  addRitual: (ritual: Omit<Ritual, 'id'>, window?: TimeOfDay) => Promise<boolean>;
  updateRitual: (id: string, changes: RitualChanges, window?: TimeOfDay) => Promise<boolean>;
  deleteRitual: (id: string) => Promise<boolean>;
  loadRituals: () => Promise<void>;
  loadCompletions: () => Promise<void>;
  syncRitual: (
    ritual: Ritual,
    window?: TimeOfDay,
    onCommittedAfterTimeout?: () => void,
  ) => Promise<boolean>;
  syncCompletion: (timeKey: TimeOfDay) => Promise<void>;
}
