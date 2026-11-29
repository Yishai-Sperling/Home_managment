import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Location from 'expo-location';
import { supabase } from '@/lib/supabase';
import { classifyPosition, distanceMeters } from './geo';
import { GEOFENCE_TASK, applyAutoPresence, readConfig, writeConfig } from './task';

export interface HomeLocation { lat: number; lng: number; radius: number }

/** גיאופנסינג ברקע לא נתמך ב-Expo Go ובסימולטור. */
export function geofenceSupported(): boolean {
  return Device.isDevice && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
}

export type PermissionResult = 'granted' | 'foreground_denied' | 'background_denied';

/** קודם הרשאת מיקום בזמן שימוש, ואז "תמיד" (באנדרואיד 11+ נפתחות הגדרות המערכת). */
export async function ensureGeofencePermissions(): Promise<PermissionResult> {
  let fg = await Location.getForegroundPermissionsAsync();
  if (!fg.granted) fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return 'foreground_denied';
  let bg = await Location.getBackgroundPermissionsAsync();
  if (!bg.granted) bg = await Location.requestBackgroundPermissionsAsync();
  return bg.granted ? 'granted' : 'background_denied';
}

async function startGeofence(home: HomeLocation) {
  await Location.startGeofencingAsync(GEOFENCE_TASK, [
    { identifier: 'home', latitude: home.lat, longitude: home.lng, radius: home.radius, notifyOnEnter: true, notifyOnExit: true },
  ]);
}

export async function stopGeofence() {
  try {
    if (await Location.hasStartedGeofencingAsync(GEOFENCE_TASK)) await Location.stopGeofencingAsync(GEOFENCE_TASK);
  } catch { /* לא קריטי */ }
}

/** המיקום הנוכחי (בזמן שימוש), לקביעת מיקום הבית. */
export async function getCurrentLatLng(): Promise<{ lat: number; lng: number; accuracy: number | null } | 'denied'> {
  let fg = await Location.getForegroundPermissionsAsync();
  if (!fg.granted) fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return 'denied';
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null };
}

/** מפעיל עדכון אוטומטי: הרשאות, רישום האזור, וקביעת המצב הנוכחי (בבית/בחוץ) מיד. */
export async function enableAutoPresence(houseId: string, home: HomeLocation): Promise<PermissionResult | 'ok'> {
  const perm = await ensureGeofencePermissions();
  if (perm !== 'granted') return perm;
  await writeConfig({ enabled: true, houseId });
  await startGeofence(home);
  const reading = await measureAgainstHome(home, true);
  if (reading && reading.verdict !== 'unknown') await applyAutoPresence(houseId, reading.verdict, true);
  return 'ok';
}

export async function disableAutoPresence() {
  await writeConfig(null);
  await stopGeofence();
}

export interface HomeReading {
  distance: number;
  accuracy: number | null;
  verdict: 'home' | 'away' | 'unknown';
}

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

/** מודד את המרחק מהבית. משתמש במיקום ישן רק אם הוא מהדקה האחרונה ומדויק; אחרת מבקש מיקום עדכני. */
export async function measureAgainstHome(home: HomeLocation, fresh = false): Promise<HomeReading | null> {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (!fg.granted) return null;
    let pos: Location.LocationObject | null = null;
    if (!fresh) pos = await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 150 });
    if (!pos) pos = await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 20_000);
    if (!pos) return null;
    const distance = distanceMeters(
      { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
      { latitude: home.lat, longitude: home.lng },
    );
    const accuracy = pos.coords.accuracy ?? null;
    return { distance, accuracy, verdict: classifyPosition(distance, accuracy, home.radius) };
  } catch {
    return null;
  }
}

/**
 * בפתיחת האפליקציה: קובע בבית/בחוץ לפי מיקום עדכני ומעדכן את הסטטוס, כדי לתקן אירוע ברקע שנבלע.
 * לא דורס סימון ידני "חוזר עוד מעט", ולא מעדכן כשהמדידה לא ברורה.
 */
export async function refreshAutoPresence(houseId: string, home: HomeLocation) {
  try {
    const { data: session } = await supabase.auth.getSession();
    const uid = session.session?.user.id;
    if (!uid) return;
    const { data: row } = await supabase
      .from('house_members').select('presence, presence_auto, presence_updated_at').eq('house_id', houseId).eq('user_id', uid).maybeSingle();
    if (row?.presence === 'soon' && !row.presence_auto) return;
    const reading = await measureAgainstHome(home);
    if (!reading || reading.verdict === 'unknown') return;
    const status = reading.verdict;
    const ageMs = row?.presence_updated_at ? Date.now() - new Date(row.presence_updated_at).getTime() : Infinity;
    if (row?.presence === status && row.presence_auto && ageMs < 6 * 60 * 60 * 1000) return;
    await applyAutoPresence(houseId, status, true);
  } catch { /* לא קריטי */ }
}

/** בפתיחת האפליקציה ובשינוי מיקום הבית: רושם מחדש את האזור (אם הפיצ'ר מופעל על המכשיר הזה). */
export async function syncGeofence(houseId: string, home: HomeLocation | null) {
  try {
    const cfg = await readConfig();
    if (!cfg?.enabled || cfg.houseId !== houseId) return;
    if (!home) { await stopGeofence(); return; }
    const bg = await Location.getBackgroundPermissionsAsync();
    if (!bg.granted) return;
    await startGeofence(home);
    await refreshAutoPresence(houseId, home);
  } catch { /* לא קריטי */ }
}
