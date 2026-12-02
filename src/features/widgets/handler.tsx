import React from 'react';
import { FlexWidget, TextWidget, registerWidgetTaskHandler, requestWidgetUpdate, type WidgetInfo, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { palette } from '@/theme';
import { loadPresence, loadShopping, readCache, writeCache, type MemberSnapshot, type ShoppingSnapshot, type WidgetData } from './data';
import { rowsForHeight } from './layout';
import { readOpacity } from './prefs';
import { SHOPPING_ROW_DP, ShoppingWidget, WhoIsHomeWidget } from './widgets';

export const WIDGET_NAMES = { shopping: 'ShoppingWidget', presence: 'WhoIsHomeWidget' } as const;

type Result = WidgetData<ShoppingSnapshot> | WidgetData<MemberSnapshot[]>;

/** מצייר את הווידג'ט בגרסת בהיר וכהה מתוך תוצאה נתונה (טרייה, שמורה או "טוען"). */
function draw(name: string, info: WidgetInfo, result: Result, opacity = 100, updatedAt?: number) {
  const bg = opacity / 100;
  const height = info.height || 110;
  const width = info.width || 250;
  if (name === WIDGET_NAMES.shopping) {
    const maxRows = rowsForHeight(height, SHOPPING_ROW_DP, 48);
    const r = result as WidgetData<ShoppingSnapshot>;
    return {
      light: <ShoppingWidget c={palette.light} result={r} maxRows={maxRows} bg={bg} updatedAt={updatedAt} />,
      dark: <ShoppingWidget c={palette.dark} result={r} maxRows={maxRows} bg={bg} updatedAt={updatedAt} />,
    };
  }
  const r = result as WidgetData<MemberSnapshot[]>;
  return {
    light: <WhoIsHomeWidget c={palette.light} result={r} width={width} height={height} bg={bg} updatedAt={updatedAt} />,
    dark: <WhoIsHomeWidget c={palette.dark} result={r} width={width} height={height} bg={bg} updatedAt={updatedAt} />,
  };
}

async function fetchFresh(name: string): Promise<Result> {
  return name === WIDGET_NAMES.shopping ? loadShopping() : loadPresence();
}

/** ווידג'ט שגיאה פשוט (בלי רכיבי פונקציה, רק רכיבי הספרייה). */
function errorWidget(message: string) {
  return (
    <FlexWidget style={{ height: 'match_parent', width: 'match_parent', backgroundColor: '#FFFFFF', borderRadius: 20, padding: 12 }}>
      <TextWidget text="שגיאה בטעינת הווידג'ט" style={{ fontSize: 14, fontWeight: 'bold', color: '#DC2626' }} />
      <TextWidget text={message.slice(0, 140)} maxLines={4} style={{ fontSize: 11, color: '#6B7280' }} />
    </FlexWidget>
  );
}

async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetAction === 'WIDGET_DELETED') return;
  const name = props.widgetInfo.widgetName;
  try {
    // שלב 1: מציירים מיד את העותק השמור (או "טוען…"), כדי שהווידג'ט לא יישאר ריק
    const cached = await readCache<Result>(name);
    const opacity = await readOpacity();
    props.renderWidget(draw(name, props.widgetInfo, cached?.result ?? { state: 'loading' }, opacity, cached?.at));
    // שלב 2: מביאים נתונים טריים ומציירים שוב
    const fresh = await fetchFresh(name);
    if (fresh.state === 'ok') await writeCache(name, fresh);
    // אם הרענון נכשל והיה עותק שמור, משאירים אותו במקום להציג שגיאה
    if (!(fresh.state === 'error' && cached)) props.renderWidget(draw(name, props.widgetInfo, fresh, opacity, Date.now()));
  } catch (e) {
    try {
      props.renderWidget(errorWidget(e instanceof Error ? e.message : String(e)));
    } catch { /* אין מה לעשות */ }
  }
}

/** נקרא בטעינת האפליקציה (גם ברקע): מחבר את הווידג'טים של אנדרואיד לפונקציית הציור. */
export function registerWidgets() {
  registerWidgetTaskHandler(widgetTaskHandler);
}

/** מרענן את כל הווידג'טים שמוצגים במסך הבית (מהאפליקציה, אחרי שינוי נתונים). */
export async function refreshWidgets() {
  try {
    await Promise.all(
      Object.values(WIDGET_NAMES).map((widgetName) =>
        requestWidgetUpdate({
          widgetName,
          renderWidget: async (info) => {
            const fresh = await fetchFresh(widgetName);
            if (fresh.state === 'ok') await writeCache(widgetName, fresh);
            return draw(widgetName, info, fresh, await readOpacity(), Date.now());
          },
        }),
      ),
    );
  } catch {
    // לא קריטי
  }
}
