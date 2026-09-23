import { describe, it, expect } from 'vitest';
import { Colors } from './colors';

describe('Colors', () => {
  it('has brand colors', () => {
    expect(Colors.sage).toBe('#4A7A4E');
    expect(Colors.forest).toBe('#1F3320');
    expect(Colors.cream).toBe('#FAF7F2');
  });

  it('has semantic colors', () => {
    expect(Colors.background).toBe('#EFEAE2');
    expect(Colors.surface).toBe('#FAF7F2');
    expect(Colors.textPrimary).toBe('#1A1A1A');
    expect(Colors.accent).toBe('#4A7A4E');
  });

  it('has timeGradients for morning, afternoon, evening', () => {
    const times = ['morning', 'afternoon', 'evening'] as const;
    for (const t of times) {
      expect(Colors.timeGradients[t]).toMatchObject({
        top: expect.any(String),
        mid: expect.any(String),
        bot: expect.any(String),
      });
    }
  });

  it('has tab bar glass colors', () => {
    expect(Colors.tabBarGlass).toBeTruthy();
    expect(Colors.tabBarBorder).toBeTruthy();
  });
});
