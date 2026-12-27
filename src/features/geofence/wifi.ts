import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { supabase } from '@/lib/supabase';
import { logGeo } from './log';
import { applyAutoPresence, readConfig } from './task';

/**
 * זיהוי "בבית" לפי הוויי-פיי של הבית, כאינדיקטור נוסף למיקום (עובד גם כשהמיקום בטלפון כבוי).
 * השרת משווה את כתובת האינטרנט שממנה הטלפון פונה לכתובות שנלמדו כ"רשת הבית" (0020_house_networks.sql).
 * רק "בבית": ניתוק מהוויי-פיי לא מסמן "בחוץ", כי הוא קורה גם בבית.
 */

type NetworkModule = { getNetworkStateAsync(): Promise<{ type?: string; isConnected?: boolean }> };

/** מחובר לוויי-פיי? ב-APK ישן בלי expo-network מחזיר false, ואז הזיהוי פשוט לא פועל. */
export async function onWifi(): Promise<boolean> {
  try {
    const net = requireOptionalNativeModule<NetworkModule>('ExpoNetwork');
    if (!net) return false;
    const s = await net.getNetworkStateAsync();
    return s.type === 'WIFI' && s.isConnected !== false;
  } catch {
    return false;
  }
}

const CHECK_KEY = 'wifi:lastCheck';
export const CHECK_GAP_MS = 10 * 60_000;

/** הפונקציה בשרת עוד לא קיימת (המיגרציה לא רצה): לא שגיאה, פשוט אין זיהוי. */
const missingFunction = (e: { code?: string; message?: string } | null) => !!e && (e.code === 'PGRST202' || /wifi_home_check/.test(e.message ?? ''));

/** לומד את הרשת הנוכחית כ"רשת הבית". נקרא רק אחרי מדידת מיקום טרייה שאמרה "בבית", וכשהטלפון בוויי-פיי. */
export async function learnHomeNetwork(houseId: string) {
  try {
    if (!(await onWifi())) return;
    const { error } = await supabase.rpc('wifi_home_check', { p_house: houseId, p_learn: true });
    if (!error) await logGeo('וויי-פיי: הרשת הנוכחית נשמרה כרשת הבית');
    else if (!missingFunction(error)) await logGeo(`וויי-פיי: שמירת הרשת נכשלה: ${error.message}`);
  } catch { /* לא קריטי */ }
}

/**
 * בכל התעוררות (פתיחה, ווידג'ט, הודעה, שירות "שמור ער"), לכל היותר פעם ב-10 דקות:
 * אם הטלפון בוויי-פיי של הבית והסטטוס עוד לא "בבית", מסמן "בבית".
 */
export async function checkWifiPresence(force = false): Promise<boolean> {
  try {
    const cfg = await readConfig();
    if (!cfg?.enabled) return false;
    const now = Date.now();
    if (!force) {
      const last = Number((await AsyncStorage.getItem(CHECK_KEY)) ?? 0);
      if (now - last < CHECK_GAP_MS) return false;
    }
    await AsyncStorage.setItem(CHECK_KEY, String(now));
    if (!(await onWifi())) return false;
    const { data, error } = await supabase.rpc('wifi_home_check', { p_house: cfg.houseId, p_learn: false });
    if (error) { if (!missingFunction(error)) await logGeo(`וויי-פיי: הבדיקה נכשלה: ${error.message}`); return false; }
    if (data !== true) return false;
    const { data: s } = await supabase.auth.getSession();
    const uid = s.session?.user.id;
    if (!uid) return false;
    const { data: row } = await supabase.from('house_members').select('presence').eq('house_id', cfg.houseId).eq('user_id', uid).maybeSingle();
    if (row?.presence === 'home') return true;
    await logGeo('וויי-פיי: מחובר לרשת הבית, מסמן בבית');
    await applyAutoPresence(cfg.houseId, 'home');
    return true;
  } catch {
    return false;
  }
}
