import { useEffect } from 'react';
import { router } from 'expo-router';
import { useSession } from '@/lib/session';
import { registerForPush } from './registerPush';
import { routeForNotification } from './route';

/** מחדש את הרישום להתראות באתר, ופותח את המסך הנכון בלחיצה על התראה כשהאתר כבר פתוח. */
export function usePushRegistration(enabled: boolean, registrationReady = true) {
  const { session } = useSession();
  const userId = session?.user.id;

  useEffect(() => {
    if (enabled && registrationReady && userId) registerForPush(userId);
  }, [enabled, registrationReady, userId]);

  useEffect(() => {
    if (!enabled || !('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; screen?: string } | null;
      if (data?.type !== 'open-notification') return;
      const route = routeForNotification(data);
      if (route) router.navigate(route as never);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    navigator.serviceWorker.startMessages();
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [enabled]);
}
