import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { callSetPresence } from '@/features/presence/rpc';
import { supabase } from '@/lib/supabase';
import { logGeo } from './log';
import { measureAgainstHome } from './measure';
import { shouldApplyPresence, type LastApplied } from './geo';

export const GEOFENCE_TASK = 'home-geofence';
export const CONFIG_KEY = 'geofence:config';
const LAST_KEY = 'geofence:last';

export interface GeofenceHome { lat: number; lng: number; radius: number }
export interface GeofenceConfig { enabled: boolean; houseId: string; home?: GeofenceHome }

export async function readConfig(): Promise<GeofenceConfig | null> {
  try {
    const raw = await AsyncStorage.getItem(CONFIG_KEY);
    return raw ? (JSON.parse(raw) as GeofenceConfig) : null;
  } catch {
    return null;
  }
}

export async function writeConfig(cfg: GeofenceConfig | null) {
  try {
    if (cfg) await AsyncStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
    else await AsyncStorage.removeItem(CONFIG_KEY);
  } catch { /* לא קריטי */ }
}

/** שולח "בבית"/"בחוץ" לשרת (עם הגנה מפני ריצוד). רץ גם ברקע, כשהאפליקציה סגורה. */
export async function applyAutoPresence(houseId: string, status: 'home' | 'away', force = false) {
  try {
    const now = Date.now();
    let last: LastApplied | null = null;
    try {
      const raw = await AsyncStorage.getItem(LAST_KEY);
      last = raw ? (JSON.parse(raw) as LastApplied) : null;
    } catch { /* אין היסטוריה */ }
    if (!force && !shouldApplyPresence(status, last, now)) { await logGeo(`דילוג: ${status} זהה לאחרון (פחות מ-2 דק׳)`); return; }

    const { data } = await supabase.auth.getSession(); // מרענן טוקן שפג אם צריך
    if (!data.session) { await logGeo('נכשל: אין התחברות (session)'); return; }
    const { error } = await callSetPresence({ houseId, status, eta: null, auto: true });
    if (!error) await AsyncStorage.setItem(LAST_KEY, JSON.stringify({ status, at: now }));
    await logGeo(error ? `נכשל בשליחת ${status}: ${error.message}` : `נשלח לשרת: ${status}`);
  } catch { /* ברקע: לא להפיל את המשימה */ }
}

// חייב להיות מוגדר בטעינת האפליקציה (גם כשהמערכת מעירה אותה ברקע): מיובא מ-index.js
TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(
  GEOFENCE_TASK,
  async ({ data, error }) => {
    if (error || !data) { await logGeo(`אירוע גדר עם שגיאה: ${error?.message ?? 'ללא נתונים'}`); return; }
    const cfg = await readConfig();
    const status = data.eventType === Location.GeofencingEventType.Enter ? 'home' : 'away';
    await logGeo(`אירוע גדר: ${status === 'home' ? 'כניסה' : 'יציאה'}${cfg?.enabled ? '' : ' (המכשיר לא מופעל, מתעלם)'}`);
    if (!cfg?.enabled) return;
    // "יצאתי" מאומת במדידה טרייה: אירוע יציאה שגוי בקצה האזור היה מסמן "בחוץ" למי שנמצא בבית
    if (status === 'away' && cfg.home) {
      const reading = await measureAgainstHome(cfg.home, true);
      if (reading?.verdict === 'home') { await logGeo(`יציאה בוטלה: המדידה מראה בבית (${Math.round(reading.distance)} מ׳)`); return; }
    }
    await applyAutoPresence(cfg.houseId, status);
  },
);
