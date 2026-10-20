import { describe, expect, it } from 'vitest';
import { Colors } from './colors';
import { Elevation, FocusRing, Glow } from './elevation';

const SHADOW_KEYS = ['shadowColor', 'shadowOffset', 'shadowOpacity', 'shadowRadius', 'elevation'];

// SIM-197: depth comes from one ladder, not a recipe per component.
describe('Elevation', () => {
  it('has three levels, each deeper than the last', () => {
    const levels = [Elevation.raised, Elevation.card, Elevation.floating];
    expect(Object.keys(Elevation).filter((key) => key !== 'none')).toEqual(['raised', 'card', 'floating']);
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i].shadowOffset.height).toBeGreaterThan(levels[i - 1].shadowOffset.height);
      expect(levels[i].shadowRadius).toBeGreaterThan(levels[i - 1].shadowRadius);
      expect(levels[i].elevation).toBeGreaterThan(levels[i - 1].elevation);
    }
  });

  it('sets every shadow property on every level, so a level never inherits half a shadow', () => {
    for (const level of [Elevation.raised, Elevation.card, Elevation.floating, Glow.button, Glow.cta, FocusRing]) {
      expect(Object.keys(level).sort()).toEqual([...SHADOW_KEYS].sort());
    }
  });

  it('casts neutral shadows from the ink colour, with the strength in the colour', () => {
    for (const level of [Elevation.raised, Elevation.card, Elevation.floating]) {
      expect(level.shadowColor).toMatch(/^rgba\(30,30,30,0?\.\d+\)$/);
      expect(level.shadowOpacity).toBe(1);
    }
  });

  it('none removes a shadow on both platforms', () => {
    expect(Elevation.none).toEqual({ shadowOpacity: 0, elevation: 0 });
  });
});

describe('Glow and FocusRing', () => {
  it('tint with the accent colour', () => {
    for (const level of [Glow.button, Glow.cta, FocusRing]) expect(level.shadowColor).toBe(Colors.accent);
  });

  it('the CTA glow sits further from the surface than the button glow', () => {
    expect(Glow.cta.shadowOffset.height).toBeGreaterThan(Glow.button.shadowOffset.height);
    expect(Glow.cta.shadowRadius).toBeGreaterThan(Glow.button.shadowRadius);
  });

  it('the focus ring is centred: no offset', () => {
    expect(FocusRing.shadowOffset).toEqual({ width: 0, height: 0 });
  });
});
