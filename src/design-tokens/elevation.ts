import { Colors } from './colors';

/**
 * Depth (SIM-197). Three neutral levels, one ladder for the whole app, in place of a shadow recipe
 * per component. Each level sets all five shadow properties, so a style never keeps half of
 * another's shadow: iOS draws `shadow*`, Android `elevation`. Neutral shadows are cast from the
 * ink colour with the strength in the colour's alpha, as the components did before.
 *
 *   raised    a selected control sitting on its track (the Today/Week segment)
 *   card      a resting card (Settings groups and profile)
 *   floating  a surface that floats over the page (the Premium card, the tab bar)
 */
const ink = (alpha: number) => `rgba(30,30,30,${alpha})`;

export const Elevation = {
  raised: { shadowColor: ink(0.08), shadowOffset: { width: 0, height: 1 }, shadowOpacity: 1, shadowRadius: 2, elevation: 1 },
  card: { shadowColor: ink(0.04), shadowOffset: { width: 0, height: 4 }, shadowOpacity: 1, shadowRadius: 12, elevation: 2 },
  floating: { shadowColor: ink(0.18), shadowOffset: { width: 0, height: 6 }, shadowOpacity: 1, shadowRadius: 16, elevation: 8 },
  /** Turns a level off, as a disabled state does. */
  none: { shadowOpacity: 0, elevation: 0 },
} as const;

/**
 * An accent-coloured glow under a primary action, at two of the ladder's distances: `button` for
 * a compact control (Begin, the + button, the profile avatar), `cta` for the full-width onboarding
 * call to action.
 */
export const Glow = {
  button: { shadowColor: Colors.accent, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.28, shadowRadius: 8, elevation: 4 },
  cta: { shadowColor: Colors.accent, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.2, shadowRadius: 16, elevation: 6 },
} as const;

/** The keyboard and switch-control focus ring: a centred accent halo, not depth. */
export const FocusRing = {
  shadowColor: Colors.accent,
  shadowOffset: { width: 0, height: 0 },
  shadowOpacity: 0.18,
  shadowRadius: 10,
  elevation: 2,
} as const;
