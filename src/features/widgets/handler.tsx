import React from 'react';
import { FlexWidget, TextWidget, registerWidgetTaskHandler, requestWidgetUpdate, type WidgetInfo, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { palette } from '@/theme';
import { loadPresence, loadShopping } from './data';
import { rowsForHeight } from './layout';
import { ShoppingWidget, WhoIsHomeWidget } from './widgets';

export const WIDGET_NAMES = { shopping: 'ShoppingWidget', presence: 'WhoIsHomeWidget' } as const;

/** מצייר את הווידג'ט המבוקש בגרסת בהיר וכהה, עם נתונים טריים מ-Supabase. */
async function build(name: string, info: WidgetInfo) {
  const height = info.height || 160;
  if (name === WIDGET_NAMES.shopping) {
    const result = await loadShopping();
    const maxRows = rowsForHeight(height, 26);
    return {
      light: <ShoppingWidget c={palette.light} result={result} maxRows={maxRows} />,
      dark: <ShoppingWidget c={palette.dark} result={result} maxRows={maxRows} />,
    };
  }
  const result = await loadPresence();
  const maxRows = rowsForHeight(height, 28);
  return {
    light: <WhoIsHomeWidget c={palette.light} result={result} maxRows={maxRows} />,
    dark: <WhoIsHomeWidget c={palette.dark} result={result} maxRows={maxRows} />,
  };
}

/** ווידג'ט שגיאה פשוט (בלי רכיבי פונקציה, רק רכיבי הספרייה). */
function errorWidget(message: string) {
  return (
    <FlexWidget style={{ height: 'match_parent', width: 'match_parent', backgroundColor: '#FFFFFF', borderRadius: 22, padding: 14 }}>
      <TextWidget text="שגיאה בטעינת הווידג'ט" style={{ fontSize: 15, fontWeight: 'bold', color: '#DC2626' }} />
      <TextWidget text={message.slice(0, 140)} maxLines={4} style={{ fontSize: 12, color: '#6B7280' }} />
    </FlexWidget>
  );
}

async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetAction === 'WIDGET_DELETED') return;
  try {
    props.renderWidget(await build(props.widgetInfo.widgetName, props.widgetInfo));
  } catch (e) {
    // במקום ווידג'ט ריק מציגים את השגיאה, כדי שנדע מה לתקן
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
        requestWidgetUpdate({ widgetName, renderWidget: (info) => build(widgetName, info) }),
      ),
    );
  } catch {
    // לא קריטי
  }
}
