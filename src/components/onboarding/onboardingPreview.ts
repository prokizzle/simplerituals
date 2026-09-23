import type { Pack } from '../../data/packs';
import { PACK_RITUALS } from '../../data/packs';
import type { RitualEditorValue } from '../AddRitualSheet';
import type { DoneScreenProps } from './types';

/** The preview shape DoneScreen renders — kept in lockstep with its prop type. */
export type OnboardingPreview = NonNullable<DoneScreenProps['preview']>;

/**
 * What the Notify and Done screens show the user they are about to get. A
 * custom ritual always wins over the selected pack — the two paths are
 * mutually exclusive, and PackScreen clears one when the other is chosen.
 */
export function buildOnboardingPreview(
  customRitual: RitualEditorValue | null,
  selectedPack: Pack,
): OnboardingPreview {
  if (customRitual) {
    return {
      sourceName: 'your own list',
      window: customRitual.window,
      rituals: [{
        n: customRitual.name,
        sub: '',
        t: customRitual.time,
        tier: customRitual.tier,
      }],
    };
  }
  return {
    sourceName: selectedPack.name,
    window: selectedPack.tone,
    rituals: PACK_RITUALS[selectedPack.id],
  };
}
