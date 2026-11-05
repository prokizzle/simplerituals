import type { Pack } from '../data/packs';
import type { Ritual, TimeOfDay } from '../data/rituals';
import type { CompletionStatus } from '../utils/dateUtils';
import type { CompletionChange } from '../data/completionOp';

/** A completion tap this device made, until a read has accounted for it (SIM-238). */
export interface QueuedChange extends CompletionChange {
  /** Creation order; a newer tap on the same ritual supersedes an older one. */
  seq: number;
  /** `late`: past its deadline with its write still running; shown as failed, never re-sent. */
  status: 'sending' | 'late' | 'failed' | 'done';
  /** The completion clock when it last settled; 0 while sending. */
  settledAt: number;
}

export type RitualChanges = Partial<Pick<Ritual, 'n' | 'sub' | 't' | 'tier'>>;

export interface RitualState {
  uid: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  rituals: Record<TimeOfDay, Ritual[]>;
  completions: Record<string, CompletionStatus>;
  todayCompleted: Record<TimeOfDay, string[]>;
  /** Completion taps not yet accounted for by a read, oldest first (SIM-238). */
  completionOps: QueuedChange[];
  timeSegment: TimeOfDay;
  activePackId: string | null;
  completionSyncError: TimeOfDay | null;
  isSwitching: boolean;
  /**
   * Custom rituals shown optimistically whose save has not settled. The daily snapshot waits for
   * none, so it never counts a ritual that may still roll back (goodparts-1fnw).
   */
  addsInFlight: number;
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
  /** Send every failed completion tap again. */
  retryCompletions: () => Promise<void>;
}
