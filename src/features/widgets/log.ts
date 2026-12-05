import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'widget:refresh-log';
const MAX = 30;

export interface RefreshEntry {
  t: number;
  /** מי הפעיל: push (הודעה שקטה מהשרת), system (המערכת: עדכון תקופתי/הוספה/שינוי גודל), open, foreground, change */
  source: string;
  widget?: string;
  ok: boolean;
  note?: string;
}

let chain: Promise<unknown> = Promise.resolve();

/** יומן קצר של רענוני ווידג'ט, כדי שאפשר יהיה לראות מה באמת מפעיל אותם (ולמה לפעמים לא). לא זורק לעולם. */
export function logRefresh(entry: Omit<RefreshEntry, 't'>): Promise<void> {
  const next = chain.then(async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      const list: RefreshEntry[] = raw ? JSON.parse(raw) : [];
      list.push({ t: Date.now(), ...entry });
      await AsyncStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
    } catch { /* אבחון בלבד */ }
  });
  chain = next;
  return next;
}

export async function readRefreshLog(): Promise<RefreshEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as RefreshEntry[]) : [];
    return Array.isArray(list) ? list.slice().reverse() : [];
  } catch {
    return [];
  }
}

export async function clearRefreshLog() {
  try { await AsyncStorage.removeItem(KEY); } catch { /* לא קריטי */ }
}
