import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Location from 'expo-location';
import { supabase } from '@/lib/supabase';
import { measureAgainstHome, type HomeLocation } from './measure';
import { logGeo } from './log';
import { GEOFENCE_TASK, applyAutoPresence, readConfig, writeConfig } from './task';


/** גיאופנסינג ברקע לא נתמך ב-Expo Go, בסימולטור ובאתר. */
export type { HomeLocation, HomeReading } from './measure';
export { measureAgainstHome } from './measure';

export function geofenceSupported(): boolean {
  return Platform.OS !== 'web' && Device.isDevice && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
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
  // רישום מחדש גורם לאנדרואיד לדווח "כניסה" ראשונית אם אתה כבר בבית, ולכן מסמנים זאת ביומן
  await logGeo('רישום גדר מחדש (עשוי להפיק אירוע כניסה ראשוני)');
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
  await writeConfig({ enabled: true, houseId, home });
  await startGeofence(home);
  const reading = await measureAgainstHome(home, true);
  if (reading && reading.verdict !== 'unknown') await applyAutoPresence(houseId, reading.verdict, true);
  return 'ok';
}

export async function disableAutoPresence() {
  await writeConfig(null);
  await stopGeofence();
  const { stopKeepAlive } = await import('./keepAlive');
  await stopKeepAlive();
}

/**
 * בפתיחת האפליקציה: קובע בבית/בחוץ לפי מיקום עדכני ומעדכן את הסטטוס, כדי לתקן אירוע ברקע שנבלע.
 * לא דורס סימון ידני "חוזר עוד מעט", ולא מעדכן כשהמדידה לא ברורה.
 */
export async function refreshAutoPresence(houseId: string, home: HomeLocation) {
  try {
    const { data: session } = await supabase.auth.getSession();
    const uid = session.session?.user.id;
    if (!uid) { await logGeo('בדיקה: אין התחברות'); return; }
    const { data: row } = await supabase
      .from('house_members').select('presence, presence_auto, presence_updated_at').eq('house_id', houseId).eq('user_id', uid).maybeSingle();
    if (row?.presence === 'soon' && !row.presence_auto) { await logGeo('בדיקה: דילוג, סימנת "חוזר עוד מעט" ידנית'); return; }
    const reading = await measureAgainstHome(home);
    if (!reading) {
      await logGeo('בדיקה: אין מיקום (הרשאה/GPS), בודק את הוויי-פיי של הבית');
      const { checkWifiPresence } = await import('./wifi');
      await checkWifiPresence(true);
      return;
    }
    const acc = reading.accuracy != null ? ` ±${Math.round(reading.accuracy)}` : '';
    await logGeo(`בדיקה: ${Math.round(reading.distance)} מ׳${acc}, רדיוס ${home.radius} → ${reading.verdict}`);
    if (reading.verdict === 'unknown') return;
    const status = reading.verdict;
    if (status === 'home') { const { learnHomeNetwork } = await import('./wifi'); await learnHomeNetwork(houseId); }
    const ageMs = row?.presence_updated_at ? Date.now() - new Date(row.presence_updated_at).getTime() : Infinity;
    if (row?.presence === status && row.presence_auto && ageMs < 6 * 60 * 60 * 1000) { await logGeo(`בדיקה: כבר רשום ${status}, אין צורך לעדכן`); return; }
    await applyAutoPresence(houseId, status, true);
  } catch { /* לא קריטי */ }
}

/** בפתיחת האפליקציה ובשינוי מיקום הבית: רושם מחדש את האזור (אם הפיצ'ר מופעל על המכשיר הזה). */
export async function syncGeofence(houseId: string, home: HomeLocation | null) {
  try {
    const cfg = await readConfig();
    if (!cfg?.enabled || cfg.houseId !== houseId) return;
    if (!home) { await stopGeofence(); return; }
    await writeConfig({ ...cfg, home }); // המשימה ברקע משתמשת בזה כדי לאמת יציאה
    const bg = await Location.getBackgroundPermissionsAsync();
    if (!bg.granted) return;
    await startGeofence(home);
    const { syncKeepAlive } = await import('./keepAlive');
    await syncKeepAlive();
    await refreshAutoPresence(houseId, home);
  } catch { /* לא קריטי */ }
}
