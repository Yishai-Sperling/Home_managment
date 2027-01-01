import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { callSetPresence } from '@/features/presence/rpc';
import { supabase } from '@/lib/supabase';
import { confirmExit } from './exitCheck';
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

const PENDING_KEY = 'geofence:pending';
const PENDING_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const RETRY_DELAYS_MS = [0, 7000, 15000];
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface Pending { houseId: string; status: 'home' | 'away'; at: number }

async function setPending(p: Pending) {
  try { await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(p)); } catch { /* לא קריטי */ }
}
async function clearPending() {
  try { await AsyncStorage.removeItem(PENDING_KEY); } catch { /* לא קריטי */ }
}

/**
 * שולח "בבית"/"בחוץ" לשרת (עם הגנה מפני ריצוד). רץ גם ברקע, כשהאפליקציה סגורה.
 * בכשל (למשל אין אינטרנט ברגע ההגעה לבית) מנסה שוב כמה פעמים, ואם עדיין נכשל שומר "ממתין"
 * שיישלח בפעם הבאה שהאפליקציה מתעוררת (פתיחה, ווידג'ט, הודעה שקטה).
 */
export async function applyAutoPresence(houseId: string, status: 'home' | 'away', force = false, delays: number[] = RETRY_DELAYS_MS) {
  try {
    const now = Date.now();
    let last: LastApplied | null = null;
    try {
      const raw = await AsyncStorage.getItem(LAST_KEY);
      last = raw ? (JSON.parse(raw) as LastApplied) : null;
    } catch { /* אין היסטוריה */ }
    if (!force && !shouldApplyPresence(status, last, now)) { await logGeo(`דילוג: ${status} זהה לאחרון (פחות מ-2 דק׳)`); return; }

    let failure = 'אין התחברות (session)';
    for (const wait of delays) {
      if (wait) await sleep(wait);
      const { data } = await supabase.auth.getSession(); // מרענן טוקן שפג אם צריך
      if (!data.session) { failure = 'אין התחברות (session)'; continue; }
      const { error } = await callSetPresence({ houseId, status, eta: null, auto: true });
      if (!error) {
        await AsyncStorage.setItem(LAST_KEY, JSON.stringify({ status, at: now }));
        await clearPending();
        await logGeo(`נשלח לשרת: ${status}`);
        return;
      }
      failure = error.message;
    }
    await setPending({ houseId, status, at: now });
    await logGeo(`נכשל בשליחת ${status}: ${failure}. יישלח שוב כשהאפליקציה תתעורר`);
  } catch { /* ברקע: לא להפיל את המשימה */ }
}

/** שולח עדכון "בבית/בחוץ" שנכשל קודם (אם יש), בניסיון אחד. נקרא בכל התעוררות של האפליקציה. */
export async function flushPendingPresence() {
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    if (!raw) return;
    const p = JSON.parse(raw) as Pending;
    const cfg = await readConfig();
    if (!cfg?.enabled || cfg.houseId !== p.houseId || Date.now() - p.at > PENDING_MAX_AGE_MS) { await clearPending(); return; }
    await logGeo(`שולח שוב עדכון שנכשל: ${p.status}`);
    await applyAutoPresence(p.houseId, p.status, true, [0]);
  } catch { /* לא קריטי */ }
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
    // "יצאתי" מסומן רק כשמדידה טרייה מאשרת "בחוץ": אירוע יציאה שגוי (GPS חלש בבית) סימן "בחוץ" למי שנמצא בבית
    if (status === 'away' && cfg.home) {
      const home = cfg.home;
      const decision = await confirmExit(() => measureAgainstHome(home, true));
      await logGeo(decision.text);
      if (!decision.apply) return;
    }
    await applyAutoPresence(cfg.houseId, status);
  },
);
