import type { RefObject } from 'react';
import type { Text } from 'react-native';
import { Tier, TimeOfDay } from '../../data/rituals';
import { Pack, PACKS } from '../../data/packs';
import { isProPack } from '../../config/windowAccess';

/**
 * Every onboarding screen takes the ref the flow moves screen-reader focus to on a step change,
 * and puts it on its hero heading.
 */
export interface HeroProps {
  heroRef?: RefObject<Text | null>;
}

export interface ScreenProps extends HeroProps {
  onNext: () => void;
  onSignIn?: () => void;
}

export interface PackScreenProps extends HeroProps {
  selectedId: string;
  hasCustomRitual?: boolean;
  customRitualName?: string;
  options?: Pack[];
  onSelect: (id: string) => void;
  onStartCustom?: () => void;
}

export interface NotifyScreenProps extends HeroProps {
  enabledWindows?: Set<TimeOfDay>;
  firstRitualName?: string;
}

export interface DoneScreenProps extends HeroProps {
  preview?: {
    sourceName: string;
    window: TimeOfDay;
    rituals: Array<{ n: string; sub: string; t: string; tier: Tier }>;
  };
}

export const PACK_OPTIONS = PACKS.filter((p) => !isProPack(p));
