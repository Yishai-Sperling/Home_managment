import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useQueryClient } from '@tanstack/react-query';
import { refreshWidgets } from './handler';

const DEBOUNCE_MS = 4000;

/** כשנתוני הקניות או "מי בבית" משתנים באפליקציה, מרענן את הווידג'טים (בהשהיה קצרה למניעת עומס). */
export function useWidgetSync(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') return;
    refreshWidgets('open'); // רענון בפתיחה, כדי שווידג'טים קיימים יתעדכנו מיד
    // ורענון נוסף אחרי שבדיקת המיקום בפתיחה (איתור אוטומטי של "בבית") הספיקה להתעדכן בשרת
    const late = setTimeout(() => { refreshWidgets('open-late'); }, 12000);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = qc.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return;
      const root = String(event.query.queryKey[0]);
      if (root !== 'shopping' && root !== 'presence') return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { refreshWidgets('change'); }, DEBOUNCE_MS);
    });
    // חזרה לאפליקציה (גם מהרקע) והתראה שהתקבלה, למשל "מישהו הגיע הביתה", מרעננות את הווידג'טים מיד
    const appSub = AppState.addEventListener('change', (state) => { if (state === 'active') refreshWidgets('foreground'); });
    const pushSub = Notifications.addNotificationReceivedListener(() => { refreshWidgets('notification'); });
    return () => { unsub(); appSub.remove(); pushSub.remove(); if (timer) clearTimeout(timer); clearTimeout(late); };
  }, [enabled, qc]);
}
