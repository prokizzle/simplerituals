import { Tier, TimeOfDay } from '../../data/rituals';
import { Pack, PACKS } from '../../data/packs';

export interface ScreenProps {
  onNext: () => void;
  onSignIn?: () => void;
}

export interface PackScreenProps {
  selectedId: string;
  hasCustomRitual?: boolean;
  customRitualName?: string;
  options?: Pack[];
  onSelect: (id: string) => void;
  onStartCustom?: () => void;
}

export interface NotifyScreenProps {
  enabledWindows?: Set<TimeOfDay>;
  firstRitualName?: string;
}

export interface DoneScreenProps {
  preview?: {
    sourceName: string;
    window: TimeOfDay;
    rituals: Array<{ n: string; sub: string; t: string; tier: Tier }>;
  };
}

export const PACK_OPTIONS = PACKS.filter((p) => p.free);
