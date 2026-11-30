"use no memo";
// הווידג'טים נבנים על ידי קריאה ישירה לפונקציות הרכיבים (לא בתוך רינדור של React), לכן אסור ש-React Compiler יוסיף להן hooks.
import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { palette } from '@/theme';
import type { MemberSnapshot, ShoppingSnapshot, WidgetData } from './data';

type Hex = `#${string}`;
type Scheme = typeof palette.light;
const hex = (c: string) => c as Hex;

const DOT: Record<string, keyof Scheme> = { home: 'success', away: 'textMuted', soon: 'warning' };

function Shell({ c, title, count, uri, children }: { c: Scheme; title: string; count?: number | null; uri: string; children: React.ReactNode }) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri }}
      style={{ height: 'match_parent', width: 'match_parent', backgroundColor: hex(c.surface), borderRadius: 22, padding: 14, flexDirection: 'column' }}>
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <TextWidget text={title} style={{ fontSize: 17, fontWeight: 'bold', color: hex(c.text) }} />
        {count != null ? (
          <FlexWidget style={{ backgroundColor: hex(c.primarySoft), borderRadius: 12, paddingHorizontal: 9, paddingVertical: 2 }}>
            <TextWidget text={String(count)} style={{ fontSize: 13, fontWeight: 'bold', color: hex(c.primary) }} />
          </FlexWidget>
        ) : null}
      </FlexWidget>
      {/* הספרייה משטחת רק רמה אחת של מערכים ולא מסננת ערכים ריקים בתוכם, לכן משטחים כאן בעצמנו */}
      {React.Children.toArray(children)}
    </FlexWidget>
  );
}

function Message({ c, text }: { c: Scheme; text: string }) {
  return <TextWidget text={text} style={{ fontSize: 14, color: hex(c.textMuted) }} />;
}

const stateText = (s: 'signed-out' | 'no-house' | 'error') =>
  s === 'signed-out' ? 'פתח את האפליקציה כדי להתחבר' : s === 'no-house' ? 'עוד לא הצטרפת לבית' : 'לא הצלחנו לטעון. נסה שוב בעוד רגע';

export function ShoppingWidget({ c, result, maxRows }: { c: Scheme; result: WidgetData<ShoppingSnapshot>; maxRows: number }) {
  if (result.state !== 'ok') {
    return <Shell c={c} title="קניות" uri="homemgmt://shopping"><Message c={c} text={stateText(result.state)} /></Shell>;
  }
  const { items, total } = result.data;
  const shown = items.slice(0, maxRows);
  return (
    <Shell c={c} title="קניות" count={total} uri="homemgmt://shopping">
      {shown.length === 0 ? (
        <Message c={c} text="הרשימה ריקה 🎉" />
      ) : (
        shown.map((it, i) => (
          <TextWidget
            key={i}
            text={`• ${it.name}${it.quantity ? ` (${it.quantity})` : ''}`}
            truncate="END"
            maxLines={1}
            style={{ fontSize: 15, color: hex(c.text), marginBottom: 4 }}
          />
        ))
      )}
      {total > shown.length ? <Message c={c} text={`ועוד ${total - shown.length}…`} /> : null}
    </Shell>
  );
}

export function WhoIsHomeWidget({ c, result, maxRows }: { c: Scheme; result: WidgetData<MemberSnapshot[]>; maxRows: number }) {
  if (result.state !== 'ok') {
    return <Shell c={c} title="מי בבית" uri="homemgmt://"><Message c={c} text={stateText(result.state)} /></Shell>;
  }
  const members = result.data;
  const home = members.filter((m) => m.status === 'home').length;
  return (
    <Shell c={c} title="מי בבית" count={home} uri="homemgmt://">
      {members.slice(0, maxRows).map((m) => (
        <FlexWidget key={m.id} style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
          <FlexWidget style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: hex(c[DOT[m.status ?? ''] ?? 'border']), marginRight: 8, marginLeft: 8 }} />
          <TextWidget text={m.name} truncate="END" maxLines={1} style={{ fontSize: 15, fontWeight: 'bold', color: hex(c.text) }} />
          <TextWidget text={`  ${m.statusText}`} truncate="END" maxLines={1} style={{ fontSize: 14, color: hex(c.textMuted) }} />
        </FlexWidget>
      ))}
    </Shell>
  );
}
