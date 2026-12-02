import { describe, expect, it } from '@jest/globals';
import { avatarColor, initials } from './Avatar';
import { PALETTE, assignAvatarColors, registerAvatarColors } from '@/lib/avatarUtils';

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
  it('gives every member of a house a different color (up to the palette size)', () => {
    const ids = Array.from({ length: PALETTE.length }, (_, i) => `user-${i}`);
    const colors = assignAvatarColors(ids);
    expect(new Set(colors.values()).size).toBe(ids.length);
  });
  it('keeps existing colors when a new member joins', () => {
    const before = assignAvatarColors(['a', 'b', 'c']);
    const after = assignAvatarColors(['a', 'b', 'c', 'd']);
    for (const id of ['a', 'b', 'c']) expect(after.get(id)).toBe(before.get(id));
  });
  it('uses the registered unique colors instead of the hash fallback', () => {
    registerAvatarColors(['x1', 'x2', 'x3']);
    expect(new Set(['x1', 'x2', 'x3'].map(avatarColor)).size).toBe(3);
  });
});
