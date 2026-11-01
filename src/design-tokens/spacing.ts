// Spacing + radius tokens matching v2 design handoff

export const Spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  feedListCardHorizontalInset: 22,
  sheetHorizontalInset: 22,
  tabBarContentClearance: 32,
} as const;

/**
 * Corner radii (SIM-197): the only sizes components use. xs for small tiles and badges, sm for
 * inputs and buttons, md for list rows and inner cards, lg for cards and the feed surface, xl for
 * sheet tops. `pill` makes anything fully round, a capsule or a circle: React Native caps a radius
 * at half the shorter side. A screen uses at most three of the five corner sizes.
 */
const RADIUS_LG = 20;

export const Radius = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: RADIUS_LG,
  xl: 28,
  pill: 999,
  feedListSurfaceTop: RADIUS_LG,
} as const;

/**
 * Touch targets: `min` is Apple's 44pt, `android` Material's 48dp. A control meets both when its
 * layout box or its box plus `hitSlop` is at least `android` square. A slop never reaches past the
 * parent's bounds, and a sibling drawn on top of it takes the touch, so the parent has to leave
 * room (see `RitualRow`).
 */
export const HitTarget = {
  min: 44,
  android: 48,
  tabBar: 45,
} as const;
