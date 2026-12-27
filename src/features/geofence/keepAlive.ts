import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { classifyPosition, distanceMeters } from './geo';
import { logGeo } from './log';
import { applyAutoPresence, flushPendingPresence, readConfig } from './task';

/**
 * "שמור את הזיהוי ער": שירות מיקום עם התראה קבועה בשורת ההתראות.
 * אנדרואיד לא מרדים אפליקציה שמציגה התראה כזו, ולכן הכניסה והיציאה מהבית מזוהות בזמן גם כשהגדר הגיאוגרפית מאחרת.
 * בחירה לכל מכשיר, כבויה כברירת מחדל. דורש APK שנבנה עם isAndroidForegroundServiceEnabled.
 */
export const KEEPALIVE_TASK = 'home-presence-keepalive';
const KEEPALIVE_KEY = 'geofence:keepalive';

export async function readKeepAlive(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(KEEPALIVE_KEY)) === '1'; } catch { return false; }
}

async function writeKeepAlive(on: boolean) {
  try {
    if (on) await AsyncStorage.setItem(KEEPALIVE_KEY, '1');
    else await AsyncStorage.removeItem(KEEPALIVE_KEY);
  } catch { /* לא קריטי */ }
}

/** בוחר את המיקום העדכני מבין מה שהגיע, ומחליט בבית/בחוץ לפי מיקום הבית השמור. */
export function verdictFromLocations(
  locations: { coords: { latitude: number; longitude: number; accuracy: number | null }; timestamp: number }[],
  home: { lat: number; lng: number; radius: number },
): { verdict: 'home' | 'away' | 'unknown'; distance: number } | null {
  if (!locations.length) return null;
  const last = [...locations].sort((a, b) => b.timestamp - a.timestamp)[0];
  const distance = distanceMeters(
    { latitude: last.coords.latitude, longitude: last.coords.longitude },
    { latitude: home.lat, longitude: home.lng },
  );
  return { verdict: classifyPosition(distance, last.coords.accuracy ?? null, home.radius), distance };
}

export async function startKeepAlive(): Promise<boolean> {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(KEEPALIVE_TASK)) return true;
    await Location.startLocationUpdatesAsync(KEEPALIVE_TASK, {
      accuracy: Location.Accuracy.Balanced,
      distanceInterval: 50,
      deferredUpdatesInterval: 60_000,
      foregroundService: {
        notificationTitle: 'ניהול הבית',
        notificationBody: 'מזהה אוטומטית מתי אתה בבית',
        notificationColor: '#FF4D1A',
        killServiceOnDestroy: false,
      },
    });
    await logGeo('שירות "שמור ער" הופעל');
    return true;
  } catch (e) {
    await logGeo(`שירות "שמור ער" לא הופעל: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}

export async function stopKeepAlive() {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(KEEPALIVE_TASK)) await Location.stopLocationUpdatesAsync(KEEPALIVE_TASK);
  } catch { /* לא קריטי */ }
}

/** מפעיל או מכבה את השירות במכשיר הזה ושומר את הבחירה. */
export async function setKeepAlive(on: boolean): Promise<boolean> {
  if (!on) { await writeKeepAlive(false); await stopKeepAlive(); await logGeo('שירות "שמור ער" כובה'); return true; }
  const ok = await startKeepAlive();
  await writeKeepAlive(ok);
  return ok;
}

/** בפתיחת האפליקציה: מפעיל מחדש אם נבחר והזיהוי האוטומטי מופעל, ומכבה אם לא. */
export async function syncKeepAlive() {
  const cfg = await readConfig();
  if ((await readKeepAlive()) && cfg?.enabled && cfg.home) await startKeepAlive();
  else await stopKeepAlive();
}

// חייב להיות מוגדר בטעינת האפליקציה (גם ברקע): מיובא מ-index.js
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(KEEPALIVE_TASK, async ({ data, error }) => {
  try {
    if (error || !data?.locations?.length) return;
    const cfg = await readConfig();
    if (!cfg?.enabled || !cfg.home) return;
    await flushPendingPresence();
    const v = verdictFromLocations(data.locations, cfg.home);
    const { checkWifiPresence, learnHomeNetwork } = await import('./wifi');
    if (!v || v.verdict === 'unknown') { await checkWifiPresence(); return; }
    await applyAutoPresence(cfg.houseId, v.verdict); // כולל הגנה מפני ריצוד ושליחה חוזרת זהה
    if (v.verdict === 'home') await learnHomeNetwork(cfg.houseId);
  } catch { /* משימת רקע לעולם לא זורקת */ }
});
