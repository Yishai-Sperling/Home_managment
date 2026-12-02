import { describe, expect, it } from '@jest/globals';
import { avatarColor, initials } from './Avatar';
import { PALETTE, assignAvatarColors, readableTextColor, registerAvatarColors } from '@/lib/avatarUtils';

describe('avatar helpers', () => {
  it('builds initials from first and last word', () => {
    expect(initials('ישי ספרלינג')).toBe('יס');
    expect(initials('דנה')).toBe('ד');
    expect(initials('  ')).toBe('?');
    expect(initials(null)).toBe('?');
  });
  it('gives a stable color per id', () => {
    expect(avatarColor('abc')).toBe(avatarColor('abc'));
    expect(avatarColor('abc')).toMatch(/^#[0-9A-F]{6}$/);
  });
  const m = (id: string, brush: string | null = null) => ({ id, brush });

  it('gives every member without a chosen color a different color', () => {
    const ids = Array.from({ length: PALETTE.length }, (_, i) => m(`user-${i}`));
    expect(new Set(assignAvatarColors(ids).values()).size).toBe(ids.length);
  });
  it('uses the toothbrush color as the avatar color', () => {
    const colors = assignAvatarColors([m('a', '#3b82f6'), m('b')]);
    expect(colors.get('a')).toBe('#3B82F6');
  });
  it('gives members who did not choose a color a color nobody chose', () => {
    // אדום וכחול נבחרו; מי שלא בחר לא יקבל אותם
    const colors = assignAvatarColors([m('a', '#EF4444'), m('b', '#3B82F6'), m('c'), m('d')]);
    const chosen = new Set(['#EF4444', '#3B82F6']);
    expect(chosen.has(colors.get('c')!)).toBe(false);
    expect(chosen.has(colors.get('d')!)).toBe(false);
    expect(colors.get('c')).not.toBe(colors.get('d'));
    expect(new Set(colors.values()).size).toBe(4);
  });
  it('keeps existing automatic colors when a new member joins', () => {
    const before = assignAvatarColors([m('a'), m('b'), m('c')]);
    const after = assignAvatarColors([m('a'), m('b'), m('c'), m('d')]);
    for (const id of ['a', 'b', 'c']) expect(after.get(id)).toBe(before.get(id));
  });
  it('uses the registered colors instead of the hash fallback', () => {
    registerAvatarColors([m('x1'), m('x2'), m('x3')]);
    expect(new Set(['x1', 'x2', 'x3'].map(avatarColor)).size).toBe(3);
  });
  it('keeps the first six automatic colors far apart in hue', () => {
    const hue = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    const first = PALETTE.slice(0, 6).map(hue);
    for (let i = 0; i < first.length; i++) for (let j = i + 1; j < first.length; j++) {
      const diff = Math.abs(first[i] - first[j]);
      expect(Math.min(diff, 360 - diff)).toBeGreaterThanOrEqual(35);
    }
  });
  it('uses white initials on every color except a white avatar', () => {
    expect(readableTextColor('#84CC16')).toBe('#FFFFFF');
    expect(readableTextColor('#EAB308')).toBe('#FFFFFF');
    expect(readableTextColor('#3B82F6')).toBe('#FFFFFF');
    expect(readableTextColor('#111827')).toBe('#FFFFFF');
    expect(readableTextColor('#FFFFFF')).toBe('#111827');
  });
});
