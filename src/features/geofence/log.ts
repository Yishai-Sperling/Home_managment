import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'geofence:log';
const MAX = 30;

export interface GeoLogEntry { t: number; text: string }

let chain: Promise<unknown> = Promise.resolve();

/** יומן קצר של זיהוי "בבית/בחוץ" (אירועי גדר, מדידות והחלטות), כדי להבין למה סטטוס לא התעדכן. לא זורק לעולם. */
export function logGeo(text: string): Promise<void> {
  const next = chain.then(async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      const list: GeoLogEntry[] = raw ? JSON.parse(raw) : [];
      list.push({ t: Date.now(), text });
      await AsyncStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
    } catch { /* אבחון בלבד */ }
  });
  chain = next;
  return next;
}

export async function readGeoLog(): Promise<GeoLogEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as GeoLogEntry[]) : [];
    return Array.isArray(list) ? list.slice().reverse() : [];
  } catch {
    return [];
  }
}

export async function clearGeoLog() {
  try { await AsyncStorage.removeItem(KEY); } catch { /* לא קריטי */ }
}
