import { supabase } from '@/lib/supabase';

/** התראות באתר (Web Push). השרת שולח מתוך supabase/functions/notify-house, וההתראה מוצגת ב-public/sw.js. */

export type WebPushState =
  /** הדפדפן לא תומך */
  | 'unsupported'
  /** אייפון: נתמך רק אחרי הוספה למסך הבית */
  | 'needs-install'
  /** המשתמש חסם את ההתראות בהגדרות הדפדפן */
  | 'denied'
  | 'off'
  | 'on';

/** המשתמש כיבה במכשיר הזה: לא נרשמים שוב אוטומטית, למרות שההרשאה עדיין קיימת. */
const OFF_KEY = 'web-push:off';

let publicKey: string | null = null;
const listeners = new Set<() => void>();

export function subscribeWebPushState(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const changed = () => listeners.forEach((l) => l());

export function configureNotificationHandler() {}

function isUninstalledIos() {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
  return ios && nav.standalone !== true && !window.matchMedia('(display-mode: standalone)').matches;
}

const isOff = () => { try { return window.localStorage.getItem(OFF_KEY) === '1'; } catch { return false; } };
const setOff = (off: boolean) => {
  try { if (off) window.localStorage.setItem(OFF_KEY, '1'); else window.localStorage.removeItem(OFF_KEY); } catch { /* לא קריטי */ }
};

export function getWebPushState(): WebPushState {
  try {
    if (isUninstalledIos()) return 'needs-install';
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    return Notification.permission === 'granted' && !isOff() ? 'on' : 'off';
  } catch {
    return 'unsupported';
  }
}

function decodeKey(text: string) {
  const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function loadPublicKey(): Promise<string> {
  if (publicKey) return publicKey;
  const res = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/notify-house`);
  const body = (await res.json()) as { publicKey?: string };
  if (!res.ok || !body.publicKey) throw new Error('no_public_key');
  publicKey = body.publicKey;
  return publicKey;
}

async function subscribe(): Promise<void> {
  await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  const reg = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: decodeKey(await loadPublicKey()) };
  let sub: PushSubscription;
  try {
    sub = await reg.pushManager.subscribe(options);
  } catch (e) {
    // מנוי ישן שנוצר עם מפתח אחר חוסם הרשמה חדשה
    const old = await reg.pushManager.getSubscription();
    if (!old) throw e;
    await old.unsubscribe();
    sub = await reg.pushManager.subscribe(options);
  }
  const { endpoint, keys } = sub.toJSON();
  const { error } = await supabase.rpc('save_web_push_subscription', {
    p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth,
  });
  if (error) throw error;
}

/** מופעל בלחיצה בלבד: באייפון אפשר לבקש הרשאה רק מתוך לחיצה. זורק שגיאה אם ההרשמה נכשלה. */
export async function enableWebPush(): Promise<void> {
  const permission = await Notification.requestPermission();
  try {
    if (permission !== 'granted') return;
    await subscribe();
    setOff(false);
  } catch (e) {
    // ההרשאה ניתנה אבל ההרשמה נכשלה: לא מציגים "פעיל"
    setOff(true);
    throw e;
  } finally {
    changed();
  }
}

async function removeSubscription(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;
  // קודם במכשיר: גם אם אין רשת, ההתראות נפסקות והשרת ימחק את המנוי בשליחה הבאה
  await sub.unsubscribe();
  await supabase.from('web_push_subscriptions').delete().eq('endpoint', sub.endpoint);
}

export async function disableWebPush(): Promise<void> {
  setOff(true);
  try { await removeSubscription(); } finally { changed(); }
}

/** בכל כניסה לאתר: מחדש את הרישום אם ההתראות פעילות (הדפדפן עלול להחליף מנוי). לא מבקש הרשאה. */
export async function registerForPush(_userId: string): Promise<void> {
  try {
    if (getWebPushState() === 'on') await subscribe();
  } catch {
    // התראות הן תוספת: כשל כאן לא צריך להפריע לשימוש באתר
  }
}

/** לפני התנתקות, כדי שהמכשיר לא יקבל התראות של המשתמש הקודם. */
export async function unregisterPush(): Promise<void> {
  try { await removeSubscription(); } catch { /* לא קריטי */ }
}
