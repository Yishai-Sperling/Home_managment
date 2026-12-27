import React from 'react';
import { describe, expect, it } from '@jest/globals';
import { palette } from '@/theme';
import { ShoppingWidget, WhoIsHomeWidget, formatTime, isStale, presenceMetrics } from './widgets';

// buildWidgetTree אינו מיוצא מהחבילה, ולכן מיובא מנתיב הבנייה שלה (מה שהספרייה מריצה בפועל על הווידג'ט)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildWidgetTree } = require('react-native-android-widget/lib/commonjs/api/build-widget-tree') as { buildWidgetTree: (e: React.JSX.Element) => any };

const flat = (t: any): any[] => [t, ...((t.children ?? []) as any[]).flatMap(flat)];
const texts = (t: any) => flat(t).filter((n) => n.type === 'TextWidget').map((n) => String(n.props.text).replace(/\u200F/g, ''));

describe('widget trees', () => {
  it('builds the shopping widget with items and a count', () => {
    const tree = buildWidgetTree(
      <ShoppingWidget c={palette.light} maxRows={3} result={{ state: 'ok', data: { total: 5, items: [{ name: 'חלב', quantity: '2' }, { name: 'לחם', quantity: null }] } }} />,
    );
    const t = texts(tree);
    expect(t).toContain('קניות');
    expect(t).toContain('5');
    expect(t).toContain('חלב');
    expect(t).toContain('2');
    expect(t).toContain('לחם');
    expect(t).toContain('ועוד 3…');
  });
  it('shows loading text while data is being fetched', () => {
    expect(texts(buildWidgetTree(<ShoppingWidget c={palette.light} maxRows={3} result={{ state: 'loading' }} />))).toContain('טוען…');
  });
  it('shows a message for an empty list and for sign-out', () => {
    expect(texts(buildWidgetTree(<ShoppingWidget c={palette.dark} maxRows={3} result={{ state: 'ok', data: { total: 0, items: [] } }} />))).toContain('הרשימה ריקה 🎉');
    expect(texts(buildWidgetTree(<ShoppingWidget c={palette.light} maxRows={3} result={{ state: 'signed-out' }} />))).toContain('פתח את האפליקציה כדי להתחבר');
  });
  it('builds the who-is-home widget', () => {
    const tree = buildWidgetTree(
      <WhoIsHomeWidget c={palette.light} width={250} height={110} result={{ state: 'ok', data: [{ id: 'a', name: 'דנה', initials: 'ד', color: '#4F46E5', status: 'home', statusText: 'בבית' }, { id: 'b', name: 'גיל', initials: 'ג', color: '#EC4899', status: 'away', statusText: 'בחוץ' }] }} />,
    );
    const t = texts(tree);
    expect(t).toContain('מי בבית');
    expect(t).toContain('1 מתוך 2');
    expect(t).toContain('דנה');
    expect(t).toContain('גיל');
    expect(t).toContain('ד');
  });
  it('draws a green ring only around whoever is home', () => {
    const member = (id: string, status: 'home' | 'away') => ({ id, name: id, initials: id, color: '#4F46E5', status, statusText: '' });
    for (const [c, green] of [[palette.light, '#16A34A'], [palette.dark, '#4ADE80']] as const) {
      const rings = (status: 'home' | 'away') => JSON.stringify(buildWidgetTree(
        <WhoIsHomeWidget c={c} width={250} height={110} result={{ state: 'ok', data: [member('a', status)] }} />,
      )).toUpperCase().includes(green);
      expect(rings('home')).toBe(true);
      expect(rings('away')).toBe(false);
    }
  });

  it('adapts the who-is-home layout to the widget shape', () => {
    const row = presenceMetrics(320, 80, 4);
    expect(row.rows).toBe(1);
    expect(row.cols).toBe(4);
    const column = presenceMetrics(70, 330, 4);
    expect(column.cols).toBe(1);
    expect(column.rows).toBe(4);
    const square = presenceMetrics(180, 180, 4);
    expect(square.cols).toBe(2);
    expect(square.rows).toBe(2);
    expect(square.showHeader).toBe(true);
  });
  it('keeps avatars inside the widget and never smaller than needed', () => {
    for (const [w, h, n] of [[320, 80, 4], [110, 110, 6], [180, 300, 8], [70, 70, 3]] as const) {
      const m = presenceMetrics(w, h, n);
      expect(m.d).toBeLessThanOrEqual(60);
      expect(m.rows * m.cellH).toBeLessThanOrEqual(h);
      expect(m.shown).toBeGreaterThan(0);
    }
  });
  it('shows the last update time in the header', () => {
    const at = new Date(2026, 0, 5, 13, 7).getTime();
    expect(formatTime(at)).toBe('13:07');
    expect(formatTime(undefined)).toBeNull();
    const tree = buildWidgetTree(<ShoppingWidget c={palette.light} maxRows={3} updatedAt={at} result={{ state: 'ok', data: { total: 1, items: [{ name: 'חלב', quantity: null }] } }} />);
    expect(texts(tree)).toContain('13:07');
  });
});

describe('scrolling shopping widget', () => {
  const items = Array.from({ length: 30 }, (_, i) => ({ name: `פריט ${i}`, quantity: null }));
  it('puts every loaded item in a ListWidget instead of "and N more"', () => {
    const tree = buildWidgetTree(<ShoppingWidget c={palette.light} maxRows={3} scrollHeight={120} result={{ state: 'ok', data: { total: 30, items } }} />);
    const list = flat(tree).find((n) => n.type === 'ListWidget');
    expect(list).toBeTruthy();
    expect(list.children).toHaveLength(30);
    expect(texts(tree).some((t) => t.startsWith('ועוד'))).toBe(false);
  });
  it('keeps the static layout without scrollHeight and falls back to a note when empty', () => {
    const stat = buildWidgetTree(<ShoppingWidget c={palette.light} maxRows={3} result={{ state: 'ok', data: { total: 30, items } }} />);
    expect(flat(stat).some((n) => n.type === 'ListWidget')).toBe(false);
    const empty = buildWidgetTree(<ShoppingWidget c={palette.light} maxRows={3} scrollHeight={120} result={{ state: 'ok', data: { total: 0, items: [] } }} />);
    expect(texts(empty)).toContain('הרשימה ריקה 🎉');
  });
});

describe('isStale', () => {
  it('flags data older than 90 minutes only', () => {
    const now = Date.now();
    expect(isStale(now - 60 * 60_000, now)).toBe(false);
    expect(isStale(now - 91 * 60_000, now)).toBe(true);
    expect(isStale(undefined, now)).toBe(false);
  });
});
