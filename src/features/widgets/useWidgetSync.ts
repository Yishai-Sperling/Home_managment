import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { refreshWidgets } from './handler';

const DEBOUNCE_MS = 4000;

/** כשנתוני הקניות או "מי בבית" משתנים באפליקציה, מרענן את הווידג'טים (בהשהיה קצרה למניעת עומס). */
export function useWidgetSync(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') return;
    refreshWidgets(); // רענון אחד בפתיחה, כדי שווידג'טים קיימים יתעדכנו מיד
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = qc.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return;
      const root = String(event.query.queryKey[0]);
      if (root !== 'shopping' && root !== 'presence') return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { refreshWidgets(); }, DEBOUNCE_MS);
    });
    return () => { unsub(); if (timer) clearTimeout(timer); };
  }, [enabled, qc]);
}
