import { useEffect, useRef } from 'react';
import { router, usePathname, useRootNavigationState } from 'expo-router';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSession } from '@/lib/session';
import { configureNotificationHandler, registerForPush } from './registerPush';
import { routeForNotification } from './route';

const HANDLED_KEY = 'push:lastHandledResponse';

configureNotificationHandler();

/**
 * רושם את המכשיר להתראות כשיש משתמש מחובר, ופותח את המסך הנכון בלחיצה על התראה.
 * הניווט מתבצע רק אחרי שהנווט (Stack) נטען ויש בית פעיל: ניווט מוקדם מדי (בזמן ספינר הטעינה)
 * גורם לתקיעה כשהאפליקציה נפתחת מלחיצה על התראה כשהייתה סגורה.
 */
export function usePushRegistration(enabled: boolean, registrationReady = true) {
  const { session } = useSession();
  const userId = session?.user.id;
  const navReady = !!useRootNavigationState()?.key;
  const lastResponse = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  useEffect(() => { pathRef.current = pathname; }, [pathname]);

  useEffect(() => {
    if (enabled && registrationReady && userId) registerForPush(userId);
  }, [enabled, registrationReady, userId]);

  useEffect(() => {
    if (!enabled || !navReady || !lastResponse) return;
    const id = `${lastResponse.notification.request.identifier}:${lastResponse.notification.date}`;
    if (handled.current === id) return;
    const route = routeForNotification(lastResponse.notification.request.content.data);
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      // "ההתראה האחרונה שנלחצה" נשארת זמינה גם בפתיחות מאוחרות של האפליקציה (מהאייקון או מהאחרונות),
      // ולכן מנווטים רק אם עוד לא טיפלנו בה, גם בין הפעלות. אחרת האפליקציה "קופצת" למסך של התראה ישנה.
      let already = false;
      try { already = (await AsyncStorage.getItem(HANDLED_KEY)) === id; } catch { /* ממשיכים */ }
      if (cancelled) return;
      if (already) { handled.current = id; return; }
      if (!route) { handled.current = id; return; }
      // השהיה קצרה כדי שהמסכים הראשוניים יסיימו להיטען לפני הניווט
      timer = setTimeout(() => {
        handled.current = id;
        AsyncStorage.setItem(HANDLED_KEY, id).catch(() => {});
        try {
          // +native-intent כבר ניווט למסך הזה בדרך כלל; לא מוסיפים עותק נוסף למחסנית
          if (pathRef.current !== route) router.push(route as never);
        } catch {
          // אם הניווט נכשל, האפליקציה פשוט נשארת במסך הבית
        }
      }, 400);
    })();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [enabled, navReady, lastResponse]);
}
