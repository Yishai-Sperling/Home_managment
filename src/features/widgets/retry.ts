import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';

/**
 * ניסיון חוזר אחרי רענון ווידג'ט שנכשל ברקע: הרכיב הנייטיבי (modules/widget-retry) מתזמן ב-WorkManager
 * עדכון ווידג'ט בעוד דקה, כשיש רשת. בגרסת APK ישנה בלי הרכיב זה לא עושה כלום. לא זורק לעולם.
 */
const DELAY_SECONDS = 60;
const MAX_ATTEMPTS = 3;
const WINDOW_MS = 15 * 60 * 1000;
const key = (widget: string) => `widget:retry:${widget}`;

export async function scheduleRetry(widget: string): Promise<boolean> {
  try {
    const native = requireOptionalNativeModule<{ schedule(delaySeconds: number): boolean }>('WidgetRetry');
    if (!native) return false;
    const raw = await AsyncStorage.getItem(key(widget));
    const prev = raw ? (JSON.parse(raw) as { n: number; at: number }) : null;
    const n = prev && Date.now() - prev.at < WINDOW_MS ? prev.n : 0;
    // תקרה, כדי שבלי שרת זמין הטלפון לא ינסה כל דקה בלי סוף
    if (n >= MAX_ATTEMPTS) return false;
    await AsyncStorage.setItem(key(widget), JSON.stringify({ n: n + 1, at: Date.now() }));
    return native.schedule(DELAY_SECONDS);
  } catch {
    return false;
  }
}

export async function clearRetry(widget: string): Promise<void> {
  try { await AsyncStorage.removeItem(key(widget)); } catch { /* לא קריטי */ }
}
