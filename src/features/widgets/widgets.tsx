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

/** סימן כיוון (RLM) בתחילת טקסט, כדי שגם בטלפון עם שפה אנגלית העברית והמספרים יסודרו מימין לשמאל. */
export const rtl = (t: string) => `\u200F${t}`;

const stateText = (s: 'loading' | 'signed-out' | 'no-house' | 'error') =>
  s === 'loading' ? 'טוען…'
    : s === 'signed-out' ? 'פתח את האפליקציה כדי להתחבר'
    : s === 'no-house' ? 'עוד לא הצטרפת לבית'
    : 'לא הצלחנו לטעון. נסה שוב בעוד רגע';

function Card({ c, uri, bg = 1, center = false, children }: { c: Scheme; uri: string; bg?: number; center?: boolean; children: React.ReactNode }) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri }}
      style={{ height: 'match_parent', width: 'match_parent', backgroundColor: withAlpha(c.surface, bg), borderRadius: 20, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'column', justifyContent: center ? 'center' : 'flex-start' }}>
      {/* הספרייה משטחת רק רמה אחת של מערכים ולא מסננת ערכים ריקים בתוכם, לכן משטחים כאן בעצמנו */}
      {React.Children.toArray(children)}
    </FlexWidget>
  );
}

function Header({ c, title, pill }: { c: Scheme; title: string; pill?: string | null }) {
  // הווידג'ט מצויר משמאל לימין, לכן הכותרת בצד ימין והמונה בצד שמאל
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
      {pill ? (
        <FlexWidget style={{ backgroundColor: hex(c.primarySoft), borderRadius: 10, paddingHorizontal: 8, paddingVertical: 1 }}>
          <TextWidget text={rtl(pill)} allowFontScaling={false} style={{ fontSize: 12, fontWeight: 'bold', color: hex(c.primary) }} />
        </FlexWidget>
      ) : <FlexWidget style={{ width: 1, height: 1 }} />}
      <TextWidget text={rtl(title)} allowFontScaling={false} style={{ fontSize: 15, fontWeight: 'bold', color: hex(c.text) }} />
    </FlexWidget>
  );
}

function Note({ c, text }: { c: Scheme; text: string }) {
  return <TextWidget text={rtl(text)} allowFontScaling={false} style={{ width: 'match_parent', textAlign: 'right', fontSize: 13, color: hex(c.textMuted) }} />;
}

export const SHOPPING_ROW_DP = 23;

export function ShoppingWidget({ c, result, maxRows, bg = 1 }: { c: Scheme; result: WidgetData<ShoppingSnapshot>; maxRows: number; bg?: number }) {
  if (result.state !== 'ok') {
    return <Card c={c} bg={bg} uri="homemgmt://shopping"><Header c={c} title="קניות" /><Note c={c} text={stateText(result.state)} /></Card>;
  }
  const { items, total } = result.data;
  const shown = items.slice(0, maxRows);
  const extra = total - shown.length;
  return (
    <Card c={c} bg={bg} uri="homemgmt://shopping">
      <Header c={c} title="קניות" pill={String(total)} />
      {shown.length === 0 ? <Note c={c} text="הרשימה ריקה 🎉" /> : null}
      {shown.map((it, i) => (
        <FlexWidget key={i} style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginBottom: 3 }}>
          {/* משמאל לימין: כמות, שם (מיושר לימין), נקודה */}
          {it.quantity ? <TextWidget text={rtl(it.quantity)} truncate="END" maxLines={1} allowFontScaling={false} style={{ fontSize: 12, color: hex(c.textMuted) }} /> : <FlexWidget style={{ width: 1, height: 1 }} />}
          <FlexWidget style={{ flex: 1, marginHorizontal: 8 }}>
            <TextWidget text={rtl(it.name)} truncate="END" maxLines={1} allowFontScaling={false} style={{ width: 'match_parent', textAlign: 'right', fontSize: 14, color: hex(c.text) }} />
          </FlexWidget>
          <FlexWidget style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: hex(c.primary) }} />
        </FlexWidget>
      ))}
      {extra > 0 ? <Note c={c} text={`ועוד ${extra}…`} /> : null}
    </Card>
  );
}

const RING: Record<string, keyof Scheme> = { home: 'success', soon: 'warning' };

const PAD_X = 24;
const PAD_Y = 20;
const MIN_SLOT_DP = 44;

/** מידות האווטארים לפי גודל הווידג'ט (dp): ממלאים את הרוחב ומתכווצים כשהווידג'ט קטן. */
export function presenceMetrics(width: number, height: number, count: number) {
  const showHeader = height >= 100;
  const shownCount = Math.max(1, Math.min(count, Math.floor((width - PAD_X) / MIN_SLOT_DP)));
  const slot = (width - PAD_X) / shownCount;
  const labelH = 16;
  const availH = height - PAD_Y - labelH - (showHeader ? 26 : 0);
  const d = Math.round(Math.max(24, Math.min(slot - 8, availH, 60)));
  return { showHeader, shownCount, slot, d };
}

export function WhoIsHomeWidget({ c, result, width, height, bg = 1 }: { c: Scheme; result: WidgetData<MemberSnapshot[]>; width: number; height: number; bg?: number }) {
  if (result.state !== 'ok') {
    return <Card c={c} bg={bg} center uri="homemgmt://"><Header c={c} title="מי בבית" /><Note c={c} text={stateText(result.state)} /></Card>;
  }
  const members = result.data;
  const home = members.filter((m) => m.status === 'home').length;
  const { showHeader, shownCount, d } = presenceMetrics(width, height, members.length);
  // הראשון מופיע בצד ימין
  const shown = members.slice(0, shownCount).reverse();
  return (
    <Card c={c} bg={bg} center uri="homemgmt://">
      {showHeader ? <Header c={c} title="מי בבית" pill={`${home} מתוך ${members.length}`} /> : null}
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' }}>
        {shown.map((m) => {
          const present = m.status === 'home' || m.status === 'soon';
          return (
            <FlexWidget key={m.id} style={{ flex: 1, flexDirection: 'column', alignItems: 'center' }}>
              <FlexWidget
                style={{
                  width: d, height: d, borderRadius: d / 2, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: present ? hex(m.color) : withAlpha(m.color, 0.4),
                  borderWidth: d >= 40 ? 3 : 2, borderColor: m.status && RING[m.status] ? hex(c[RING[m.status]]) : hex(c.border),
                }}>
                <TextWidget text={rtl(m.initials)} allowFontScaling={false} style={{ fontSize: Math.round(d * 0.36), fontWeight: 'bold', color: '#FFFFFF' }} />
              </FlexWidget>
              <TextWidget text={rtl(m.name)} truncate="END" maxLines={1} allowFontScaling={false} style={{ width: 'match_parent', textAlign: 'center', fontSize: 11, color: hex(present ? c.text : c.textMuted), marginTop: 3 }} />
            </FlexWidget>
          );
        })}
      </FlexWidget>
    </Card>
  );
}
