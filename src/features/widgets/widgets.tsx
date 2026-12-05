"use no memo";
// הווידג'טים נבנים על ידי קריאה ישירה לפונקציות הרכיבים (לא בתוך רינדור של React), לכן אסור ש-React Compiler יוסיף להן hooks.
import React from 'react';
import { FlexWidget, ListWidget, TextWidget } from 'react-native-android-widget';
import { readableTextColor } from '@/lib/avatarUtils';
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

/** שעה מקומית בפורמט 13:05, או ריק אם אין זמן ידוע. */
export function formatTime(at?: number): string | null {
  if (!at) return null;
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** נתונים ישנים מ-90 דקות: מסמנים את השעה בצבע בולט, כדי שלא יטעו לחשוב שהמידע עדכני. */
export const STALE_MS = 90 * 60_000;
export const isStale = (at?: number, now = Date.now()) => !!at && now - at > STALE_MS;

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

function Header({ c, title, pill, time, stale = false }: { c: Scheme; title: string; pill?: string | null; time?: string | null; stale?: boolean }) {
  // הווידג'ט מצויר משמאל לימין, לכן הכותרת בצד ימין והמונה בצד שמאל
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
      {pill ? (
        <FlexWidget style={{ backgroundColor: hex(c.primarySoft), borderRadius: 10, paddingHorizontal: 8, paddingVertical: 1 }}>
          <TextWidget text={rtl(pill)} allowFontScaling={false} style={{ fontSize: 12, fontWeight: 'bold', color: hex(c.primary) }} />
        </FlexWidget>
      ) : <FlexWidget style={{ width: 1, height: 1 }} />}
      {time ? <TextWidget text={time} allowFontScaling={false} style={{ fontSize: 10, fontWeight: stale ? 'bold' : 'normal', color: hex(stale ? c.warning : c.textMuted) }} /> : <FlexWidget style={{ width: 1, height: 1 }} />}
      <TextWidget text={rtl(title)} allowFontScaling={false} style={{ fontSize: 15, fontWeight: 'bold', color: hex(c.text) }} />
    </FlexWidget>
  );
}

function Note({ c, text }: { c: Scheme; text: string }) {
  return <TextWidget text={rtl(text)} allowFontScaling={false} style={{ width: 'match_parent', textAlign: 'right', fontSize: 13, color: hex(c.textMuted) }} />;
}

export const SHOPPING_ROW_DP = 23;

function ShoppingRow({ c, it, scroll = false }: { c: Scheme; it: ShoppingSnapshot['items'][number]; scroll?: boolean }) {
  return (
    <FlexWidget
      clickAction={scroll ? 'OPEN_URI' : undefined}
      clickActionData={scroll ? { uri: 'homemgmt://shopping' } : undefined}
      style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginBottom: 3, ...(scroll ? { height: SHOPPING_ROW_DP } : {}) }}>
      {/* משמאל לימין: כמות, שם (מיושר לימין), נקודה */}
      {it.quantity ? <TextWidget text={rtl(it.quantity)} truncate="END" maxLines={1} allowFontScaling={false} style={{ fontSize: 12, color: hex(c.textMuted) }} /> : <FlexWidget style={{ width: 1, height: 1 }} />}
      <FlexWidget style={{ flex: 1, marginHorizontal: 8 }}>
        <TextWidget text={rtl(it.name)} truncate="END" maxLines={1} allowFontScaling={false} style={{ width: 'match_parent', textAlign: 'right', fontSize: 14, color: hex(c.text) }} />
      </FlexWidget>
      <FlexWidget style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: hex(c.primary) }} />
    </FlexWidget>
  );
}

/** גובה אזור הרשימה הנגללת (dp): גובה הווידג'ט פחות ריווח וכותרת. */
export const scrollListHeight = (widgetHeight: number) => Math.max(40, Math.round(widgetHeight) - 20 - 30);

/**
 * ווידג'ט קניות. עם `scrollHeight` הרשימה נגללת (ListWidget) וכוללת את כל הפריטים שנטענו;
 * בלעדיו מוצגים `maxRows` פריטים ושורת "ועוד N…".
 */
export function ShoppingWidget({ c, result, maxRows, bg = 1, updatedAt, scrollHeight }: { c: Scheme; result: WidgetData<ShoppingSnapshot>; maxRows: number; bg?: number; updatedAt?: number; scrollHeight?: number }) {
  if (result.state !== 'ok') {
    return <Card c={c} bg={bg} uri="homemgmt://shopping"><Header c={c} title="קניות" /><Note c={c} text={stateText(result.state)} /></Card>;
  }
  const { items, total } = result.data;
  const header = <Header c={c} title="קניות" pill={String(total)} time={formatTime(updatedAt)} stale={isStale(updatedAt)} />;
  if (scrollHeight != null && items.length > 0) {
    return (
      <Card c={c} bg={bg} uri="homemgmt://shopping">
        {header}
        <ListWidget style={{ width: 'match_parent', height: scrollHeight }}>
          {items.map((it, i) => <ShoppingRow key={i} c={c} it={it} scroll />)}
        </ListWidget>
      </Card>
    );
  }
  const shown = items.slice(0, maxRows);
  const extra = total - shown.length;
  return (
    <Card c={c} bg={bg} uri="homemgmt://shopping">
      {header}
      {shown.length === 0 ? <Note c={c} text="הרשימה ריקה 🎉" /> : null}
      {shown.map((it, i) => <ShoppingRow key={i} c={c} it={it} />)}
      {extra > 0 ? <Note c={c} text={`ועוד ${extra}…`} /> : null}
    </Card>
  );
}

const RING: Record<string, keyof Scheme> = { home: 'success', soon: 'warning' };

const PAD_X = 24;
const PAD_Y = 20;
const HEADER_H = 26;
const LABEL_H = 17;
const MIN_D = 28;
const MAX_D = 60;

/**
 * פריסת "מי בבית" לפי גודל הווידג'ט (dp): בוחרת מספר עמודות כך שהאווטארים יהיו הגדולים ביותר.
 * רחב ונמוך = שורה, צר וגבוה = עמודה, ריבוע = רשת. הכותרת מוצגת כשיש לה מקום.
 */
export function presenceMetrics(width: number, height: number, count: number) {
  const innerW = Math.max(40, width - PAD_X);
  const innerH = Math.max(40, height - PAD_Y);
  const showHeader = innerH >= 70 && innerH - HEADER_H >= MIN_D + LABEL_H;
  const bodyH = innerH - (showHeader ? HEADER_H : 0);
  const n = Math.max(1, count);
  const maxRows = Math.max(1, Math.floor(bodyH / (MIN_D + LABEL_H)));
  let best = { cols: 1, rows: 1, shown: 1, d: 0, cellH: bodyH };
  for (let cols = 1; cols <= n; cols++) {
    const shown = Math.min(n, cols * maxRows);
    const rows = Math.ceil(shown / cols);
    const cellH = bodyH / rows;
    const d = Math.floor(Math.max(16, Math.min(innerW / cols - 8, cellH - LABEL_H, MAX_D)));
    if (d > best.d || (d === best.d && shown > best.shown)) best = { cols, rows, shown, d, cellH };
  }
  return { showHeader, bodyH, ...best };
}

export function WhoIsHomeWidget({ c, result, width, height, bg = 1, updatedAt }: { c: Scheme; result: WidgetData<MemberSnapshot[]>; width: number; height: number; bg?: number; updatedAt?: number }) {
  if (result.state !== 'ok') {
    return <Card c={c} bg={bg} center uri="homemgmt://"><Header c={c} title="מי בבית" /><Note c={c} text={stateText(result.state)} /></Card>;
  }
  const members = result.data;
  const home = members.filter((m) => m.status === 'home').length;
  const { showHeader, bodyH, cols, rows, shown, d, cellH } = presenceMetrics(width, height, members.length);
  const visible = members.slice(0, shown);
  const grid: (MemberSnapshot | null)[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: (MemberSnapshot | null)[] = visible.slice(r * cols, (r + 1) * cols);
    while (row.length < cols) row.push(null);
    grid.push(row.reverse()); // הראשון בצד ימין
  }
  return (
    <Card c={c} bg={bg} uri="homemgmt://">
      {showHeader ? <Header c={c} title="מי בבית" pill={`${home} מתוך ${members.length}`} time={formatTime(updatedAt)} stale={isStale(updatedAt)} /> : null}
      <FlexWidget style={{ width: 'match_parent', height: bodyH, flexDirection: 'column' }}>
        {grid.map((row, ri) => (
          <FlexWidget key={ri} style={{ width: 'match_parent', height: cellH, flexDirection: 'row', alignItems: 'center' }}>
            {row.map((m, ci) => {
              if (!m) return <FlexWidget key={`e${ci}`} style={{ flex: 1 }} />;
              const present = m.status === 'home' || m.status === 'soon';
              return (
                <FlexWidget key={m.id} style={{ flex: 1, height: cellH, flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                  <FlexWidget
                    style={{
                      width: d, height: d, borderRadius: d / 2, alignItems: 'center', justifyContent: 'center',
                      backgroundColor: present ? hex(m.color) : withAlpha(m.color, 0.4),
                      borderWidth: d >= 40 ? 3 : 2, borderColor: m.status && RING[m.status] ? hex(c[RING[m.status]]) : hex(c.border),
                    }}>
                    <TextWidget text={rtl(m.initials)} allowFontScaling={false} style={{ fontSize: Math.round(d * 0.36), fontWeight: 'bold', color: hex(readableTextColor(m.color)) }} />
                  </FlexWidget>
                  <FlexWidget style={{ width: 'match_parent', height: LABEL_H, alignItems: 'center', justifyContent: 'flex-end' }}>
                    <TextWidget text={rtl(m.name)} truncate="END" maxLines={1} allowFontScaling={false} style={{ width: 'match_parent', textAlign: 'center', fontSize: 11, color: hex(present ? c.text : c.textMuted) }} />
                  </FlexWidget>
                </FlexWidget>
              );
            })}
          </FlexWidget>
        ))}
      </FlexWidget>
    </Card>
  );
}
