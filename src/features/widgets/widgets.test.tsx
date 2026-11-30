import React from 'react';
import { describe, expect, it } from '@jest/globals';
import { palette } from '@/theme';
import { ShoppingWidget, WhoIsHomeWidget } from './widgets';

// buildWidgetTree אינו מיוצא מהחבילה, ולכן מיובא מנתיב הבנייה שלה (מה שהספרייה מריצה בפועל על הווידג'ט)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildWidgetTree } = require('react-native-android-widget/lib/commonjs/api/build-widget-tree') as { buildWidgetTree: (e: React.JSX.Element) => any };

const flat = (t: any): any[] => [t, ...((t.children ?? []) as any[]).flatMap(flat)];
const texts = (t: any) => flat(t).filter((n) => n.type === 'TextWidget').map((n) => n.props.text);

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
      <WhoIsHomeWidget c={palette.light} maxAvatars={4} showHeader result={{ state: 'ok', data: [{ id: 'a', name: 'דנה', initials: 'ד', color: '#4F46E5', status: 'home', statusText: 'בבית' }, { id: 'b', name: 'גיל', initials: 'ג', color: '#EC4899', status: 'away', statusText: 'בחוץ' }] }} />,
    );
    const t = texts(tree);
    expect(t).toContain('מי בבית');
    expect(t).toContain('1 מתוך 2');
    expect(t).toContain('דנה');
    expect(t).toContain('גיל');
    expect(t).toContain('ד');
  });
});
