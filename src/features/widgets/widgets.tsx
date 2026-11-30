"use no memo";
// הווידג'טים נבנים על ידי קריאה ישירה לפונקציות הרכיבים (לא בתוך רינדור של React), לכן אסור ש-React Compiler יוסיף להן hooks.
import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { palette } from '@/theme';
import type { MemberSnapshot, ShoppingSnapshot, WidgetData } from './data';

type Hex = `#${string}`;
type Rgba = `rgba(${number}, ${number}, ${number}, ${number})`;
type Scheme = typeof palette.light;
const hex = (c: string) => c as Hex;

/** צבע hex עם שקיפות (לעיגולים של מי שבחוץ). */
export function withAlpha(color: string, alpha: number): Rgba {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  const n = m ? parseInt(m[1], 16) : 0x808080;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const stateText = (s: 'loading' | 'signed-out' | 'no-house' | 'error') =>
  s === 'loading' ? 'טוען…'
    : s === 'signed-out' ? 'פתח את האפליקציה כדי להתחבר'
    : s === 'no-house' ? 'עוד לא הצטרפת לבית'
    : 'לא הצלחנו לטעון. נסה שוב בעוד רגע';

function Card({ c, uri, children }: { c: Scheme; uri: string; children: React.ReactNode }) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri }}
      style={{ height: 'match_parent', width: 'match_parent', backgroundColor: hex(c.surface), borderRadius: 20, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'column' }}>
      {/* הספרייה משטחת רק רמה אחת של מערכים ולא מסננת ערכים ריקים בתוכם, לכן משטחים כאן בעצמנו */}
      {React.Children.toArray(children)}
    </FlexWidget>
  );
}

function Header({ c, title, pill }: { c: Scheme; title: string; pill?: string | null }) {
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
      <TextWidget text={title} allowFontScaling={false} style={{ fontSize: 15, fontWeight: 'bold', color: hex(c.text) }} />
      {pill ? (
        <FlexWidget style={{ backgroundColor: hex(c.primarySoft), borderRadius: 10, paddingHorizontal: 8, paddingVertical: 1 }}>
          <TextWidget text={pill} allowFontScaling={false} style={{ fontSize: 12, fontWeight: 'bold', color: hex(c.primary) }} />
        </FlexWidget>
      ) : null}
    </FlexWidget>
  );
}

function Note({ c, text }: { c: Scheme; text: string }) {
  return <TextWidget text={text} allowFontScaling={false} style={{ fontSize: 13, color: hex(c.textMuted) }} />;
}

/** כמה שורות קניות נכנסות לפי הגובה (dp). */
export const SHOPPING_ROW_DP = 23;

export function ShoppingWidget({ c, result, maxRows }: { c: Scheme; result: WidgetData<ShoppingSnapshot>; maxRows: number }) {
  if (result.state !== 'ok') {
    return <Card c={c} uri="homemgmt://shopping"><Header c={c} title="קניות" /><Note c={c} text={stateText(result.state)} /></Card>;
  }
  const { items, total } = result.data;
  const shown = items.slice(0, maxRows);
  const extra = total - shown.length;
  return (
    <Card c={c} uri="homemgmt://shopping">
      <Header c={c} title="קניות" pill={String(total)} />
      {shown.length === 0 ? <Note c={c} text="הרשימה ריקה 🎉" /> : null}
      {shown.map((it, i) => (
        <FlexWidget key={i} style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginBottom: 3 }}>
          <FlexWidget style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: hex(c.primary) }} />
          <FlexWidget style={{ flex: 1, marginHorizontal: 8 }}>
            <TextWidget text={it.name} truncate="END" maxLines={1} allowFontScaling={false} style={{ fontSize: 14, color: hex(c.text) }} />
          </FlexWidget>
          {it.quantity ? <TextWidget text={it.quantity} truncate="END" maxLines={1} allowFontScaling={false} style={{ fontSize: 12, color: hex(c.textMuted) }} /> : null}
        </FlexWidget>
      ))}
      {extra > 0 ? <Note c={c} text={`ועוד ${extra}…`} /> : null}
    </Card>
  );
}

const RING: Record<string, keyof Scheme> = { home: 'success', soon: 'warning' };

/** כמה אווטארים נכנסים לפי הרוחב (dp). */
export const AVATAR_SLOT_DP = 52;

export function WhoIsHomeWidget({ c, result, maxAvatars, showHeader }: { c: Scheme; result: WidgetData<MemberSnapshot[]>; maxAvatars: number; showHeader: boolean }) {
  if (result.state !== 'ok') {
    return <Card c={c} uri="homemgmt://"><Header c={c} title="מי בבית" /><Note c={c} text={stateText(result.state)} /></Card>;
  }
  const members = result.data;
  const home = members.filter((m) => m.status === 'home').length;
  const shown = members.slice(0, maxAvatars);
  return (
    <Card c={c} uri="homemgmt://">
      {showHeader ? <Header c={c} title="מי בבית" pill={`${home} מתוך ${members.length}`} /> : null}
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'flex-start' }}>
        {shown.map((m) => {
          const present = m.status === 'home' || m.status === 'soon';
          return (
            <FlexWidget key={m.id} style={{ width: AVATAR_SLOT_DP, flexDirection: 'column', alignItems: 'center' }}>
              <FlexWidget
                style={{
                  width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: present ? hex(m.color) : withAlpha(m.color, 0.4),
                  borderWidth: 3, borderColor: m.status && RING[m.status] ? hex(c[RING[m.status]]) : hex(c.border),
                }}>
                <TextWidget text={m.initials} allowFontScaling={false} style={{ fontSize: 14, fontWeight: 'bold', color: '#FFFFFF' }} />
              </FlexWidget>
              <TextWidget text={m.name} truncate="END" maxLines={1} allowFontScaling={false} style={{ fontSize: 11, color: hex(present ? c.text : c.textMuted), marginTop: 2 }} />
            </FlexWidget>
          );
        })}
      </FlexWidget>
    </Card>
  );
}
