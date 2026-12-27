import React from 'react';
import { FlexWidget, TextWidget, registerWidgetTaskHandler, requestWidgetUpdate, type WidgetInfo, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { palette } from '@/theme';
import { readCache, type AnnouncementSnapshot, type CarSnapshot, type MemberSnapshot, type ShoppingSnapshot, type WidgetData } from './data';
import { WIDGET_NAMES, resolveWidget, type WidgetResult } from './pipeline';
import { rowsForHeight } from './layout';
import { readOpacity, readShoppingMode } from './prefs';
import { AnnouncementWidget, CarWidget, SHOPPING_ROW_DP, ShoppingWidget, WhoIsHomeWidget, scrollListHeight } from './widgets';

export { WIDGET_NAMES };

type Result = WidgetResult;

/** מצייר את הווידג'ט בגרסת בהיר וכהה מתוך תוצאה נתונה (טרייה, שמורה או "טוען"). */
function draw(name: string, info: WidgetInfo, result: Result, opacity = 100, updatedAt?: number, scroll = false) {
  const bg = opacity / 100;
  const height = info.height || 110;
  const width = info.width || 250;
  if (name === WIDGET_NAMES.shopping) {
    const maxRows = rowsForHeight(height, SHOPPING_ROW_DP, 48);
    const r = result as WidgetData<ShoppingSnapshot>;
    const scrollHeight = scroll ? scrollListHeight(height) : undefined;
    return {
      light: <ShoppingWidget c={palette.light} result={r} maxRows={maxRows} bg={bg} updatedAt={updatedAt} scrollHeight={scrollHeight} />,
      dark: <ShoppingWidget c={palette.dark} result={r} maxRows={maxRows} bg={bg} updatedAt={updatedAt} scrollHeight={scrollHeight} />,
    };
  }
  if (name === WIDGET_NAMES.car) {
    const r = result as WidgetData<CarSnapshot>;
    return { light: <CarWidget c={palette.light} result={r} bg={bg} updatedAt={updatedAt} />, dark: <CarWidget c={palette.dark} result={r} bg={bg} updatedAt={updatedAt} /> };
  }
  if (name === WIDGET_NAMES.announcement) {
    const r = result as WidgetData<AnnouncementSnapshot | null>;
    return { light: <AnnouncementWidget c={palette.light} result={r} bg={bg} updatedAt={updatedAt} />, dark: <AnnouncementWidget c={palette.dark} result={r} bg={bg} updatedAt={updatedAt} /> };
  }
  const r = result as WidgetData<MemberSnapshot[]>;
  return {
    light: <WhoIsHomeWidget c={palette.light} result={r} width={width} height={height} bg={bg} updatedAt={updatedAt} />,
    dark: <WhoIsHomeWidget c={palette.dark} result={r} width={width} height={height} bg={bg} updatedAt={updatedAt} />,
  };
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

/** שולח עדכון "בבית/בחוץ" שנכשל קודם (למשל בלי אינטרנט ברגע ההגעה), בכל התעוררות של הווידג'ט. */
async function flushPresence() {
  try {
    const { flushPendingPresence } = await import('@/features/geofence/task');
    await flushPendingPresence();
    const { checkWifiPresence } = await import('@/features/geofence/wifi');
    await checkWifiPresence();
  } catch { /* לא קריטי */ }
}

async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetAction === 'WIDGET_DELETED') return;
  const name = props.widgetInfo.widgetName;
  try {
    // שלב 1: מציירים מיד את העותק השמור (או "טוען…"), כדי שהווידג'ט לא יישאר ריק
    const cached = await readCache<Result>(name);
    const opacity = await readOpacity();
    const scroll = (await readShoppingMode()) === 'scroll';
    props.renderWidget(draw(name, props.widgetInfo, cached?.result ?? { state: 'loading' }, opacity, cached?.at, scroll));
    // שלב 2: שולחים עדכון נוכחות שנכשל קודם (אם יש), מביאים נתונים טריים ומציירים שוב
    await flushPresence();
    const { result, at } = await resolveWidget(name, `system:${props.widgetAction}`);
    props.renderWidget(draw(name, props.widgetInfo, result, opacity, at, scroll));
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
export async function refreshWidgets(source = 'app') {
  void flushPresence();
  try {
    await Promise.all(
      Object.values(WIDGET_NAMES).map((widgetName) =>
        requestWidgetUpdate({
          widgetName,
          renderWidget: async (info) => {
            const { result, at } = await resolveWidget(widgetName, source);
            return draw(widgetName, info, result, await readOpacity(), at, (await readShoppingMode()) === 'scroll');
          },
        }),
      ),
    );
  } catch {
    // לא קריטי
  }
}
