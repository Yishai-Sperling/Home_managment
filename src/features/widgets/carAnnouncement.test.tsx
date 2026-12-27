import React from 'react';
import { describe, expect, it, jest } from '@jest/globals';
import { palette } from '@/theme';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {}, getAllKeys: async () => [] }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { AnnouncementWidget, CarWidget, FONT, FONT_BOLD, whenText } = require('./widgets') as typeof import('./widgets');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { summarizeCar } = require('./data') as typeof import('./data');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildWidgetTree } = require('react-native-android-widget/lib/commonjs/api/build-widget-tree') as { buildWidgetTree: (e: React.JSX.Element) => any };

const flat = (t: any): any[] => [t, ...((t.children ?? []) as any[]).flatMap(flat)];
const textNodes = (t: any) => flat(t).filter((n) => n.type === 'TextWidget');
const texts = (t: any) => textNodes(t).map((n) => String(n.props.text).replace(/\u200F/g, ''));

const NOW = new Date(2026, 11, 27, 12, 0).getTime();
const iso = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const names: Record<string, string> = { a: 'דנה', b: 'גיל', me: 'ישי' };

describe('מפתח הרכב', () => {
  it('מזהה מי מחזיק עכשיו ומי הבא בתור', () => {
    const s = summarizeCar([
      { user_id: 'b', starts_at: iso(27, 18), ends_at: iso(27, 20), purpose: null },
      { user_id: 'a', starts_at: iso(27, 11), ends_at: iso(27, 13), purpose: 'סופר' },
    ], (id) => names[id], 'me', NOW);
    expect(s.current).toEqual({ name: 'דנה', until: iso(27, 13), purpose: 'סופר', mine: false });
    expect(s.next?.name).toBe('גיל');
  });
  it('רכב פנוי כשאין שריון פעיל, ושריון שנגמר לא נחשב', () => {
    const s = summarizeCar([{ user_id: 'a', starts_at: iso(27, 8), ends_at: iso(27, 9), purpose: null }], (id) => names[id], 'me', NOW);
    expect(s).toEqual({ current: null, next: null });
  });
  it('מציג פתק עם השם ועד מתי כשהרכב בשימוש', () => {
    const t = texts(buildWidgetTree(<CarWidget c={palette.light} now={NOW} result={{ state: 'ok', data: { current: { name: 'דנה', until: iso(27, 13, 30), purpose: 'סופר', mine: false }, next: null } }} />));
    expect(t).toContain('אצל דנה');
    expect(t).toContain('עד 13:30 · סופר');
    expect(t).toContain('בשימוש');
    expect(t).toContain('אין שריונים קרובים');
  });
  it('מציג מפתח על הוו ואת השריון הבא כשהרכב פנוי', () => {
    const tree = buildWidgetTree(<CarWidget c={palette.dark} now={NOW} result={{ state: 'ok', data: { current: null, next: { name: 'גיל', startsAt: iso(28, 8), endsAt: iso(28, 10), mine: false } } }} />);
    expect(texts(tree)).toContain('המפתח על הוו');
    expect(texts(tree)).toContain('הבא: גיל, מחר 08:00');
    expect(flat(tree).some((n) => n.type === 'SvgWidget')).toBe(true);
  });
});

describe('המודעה האחרונה', () => {
  it('מציג כותרת, תוכן וכותב', () => {
    const t = texts(buildWidgetTree(<AnnouncementWidget c={palette.light} now={NOW} result={{ state: 'ok', data: { title: 'מחר מגיע הטכנאי', body: 'מישהו צריך להיות בבית', author: 'גיל', createdAt: iso(27, 9), eventDate: iso(28, 9), high: true } }} />));
    expect(t).toEqual(expect.arrayContaining(['מחר מגיע הטכנאי', 'מישהו צריך להיות בבית', 'גיל · מחר 09:00', 'חשוב']));
  });
  it('לוח ריק', () => {
    expect(texts(buildWidgetTree(<AnnouncementWidget c={palette.light} result={{ state: 'ok', data: null }} />))).toContain('אין מודעות בלוח');
  });
});

describe('זמן קריא וגופן', () => {
  it('היום, מחר ויום בשבוע', () => {
    expect(whenText(iso(27, 18, 5), NOW)).toBe('18:05');
    expect(whenText(iso(28, 7), NOW)).toBe('מחר 07:00');
    expect(whenText(iso(30, 7), NOW)).toBe('יום ד׳ 07:00');
  });
  it('כל טקסט בווידג\'ט בגופן של האפליקציה', () => {
    const tree = buildWidgetTree(<CarWidget c={palette.light} now={NOW} result={{ state: 'ok', data: { current: null, next: null } }} />);
    for (const n of textNodes(tree)) expect([FONT.fontFamily, FONT_BOLD.fontFamily]).toContain(n.props.fontFamily);
  });
});
