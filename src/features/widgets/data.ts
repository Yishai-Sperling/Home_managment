import AsyncStorage from '@react-native-async-storage/async-storage';
import { effectivePresence, presenceText, sortByPresence } from '@/features/presence/helpers';
import { assignAvatarColors, initials } from '@/lib/avatarUtils';
import { supabase } from '@/lib/supabase';
import type { PresenceStatus } from '@/types/database';

/** נתוני הווידג'טים נטענים ישירות מ-Supabase: הם רצים גם כשהאפליקציה סגורה, ללא React Query. */

export interface ShoppingSnapshot {
  items: { name: string; quantity: string | null }[];
  total: number;
}

export interface MemberSnapshot {
  id: string;
  name: string;
  initials: string;
  color: string;
  status: PresenceStatus | null;
  statusText: string;
}

export type WidgetData<T> =
  | { state: 'ok'; data: T }
  | { state: 'loading' }
  | { state: 'signed-out' }
  | { state: 'no-house' }
  | { state: 'error' };

const CACHE_PREFIX = 'widget:cache:';

export interface CachedWidget<T> { at: number; result: T }

/** עותק אחרון של הנתונים (עם זמן השמירה), כדי שהווידג'ט יוצג מיד (גם בהוספה חוזרת) ויתרענן אחר כך. */
export async function readCache<T>(name: string): Promise<CachedWidget<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_PREFIX + name);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedWidget<T>> & { state?: string };
    // תאימות לאחור: גרסה קודמת שמרה את התוצאה עצמה בלי זמן
    if (parsed && typeof parsed.at === 'number' && parsed.result) return parsed as CachedWidget<T>;
    return parsed && parsed.state ? { at: 0, result: parsed as unknown as T } : null;
  } catch {
    return null;
  }
}

export async function writeCache<T>(name: string, result: T) {
  try { await AsyncStorage.setItem(CACHE_PREFIX + name, JSON.stringify({ at: Date.now(), result })); } catch { /* לא קריטי */ }
}

export async function clearCache(name?: string) {
  try {
    const names = name ? [name] : ['ShoppingWidget', 'WhoIsHomeWidget'];
    await Promise.all(names.map((n) => AsyncStorage.removeItem(CACHE_PREFIX + n)));
  } catch { /* לא קריטי */ }
}

async function hasStoredSession(): Promise<boolean> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    return keys.some((k) => /^sb-.+-auth-token$/.test(k));
  } catch {
    return true; // לא בטוח, עדיף לא להציג "התנתק" בטעות
  }
}

async function houseContext(): Promise<{ state: 'ok'; houseId: string } | { state: 'signed-out' } | { state: 'no-house' } | { state: 'error' }> {
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) {
    // ברקע (בלי רשת, מצב חיסכון, רענון טוקן שנכשל) getSession יכול להחזיר ריק גם כשהמשתמש מחובר.
    // רק אם אין בכלל סשן שמור בטלפון, זו התנתקות אמיתית. אחרת זו תקלה זמנית, והווידג'ט ישאיר את העותק האחרון.
    return (await hasStoredSession()) ? { state: 'error' } : { state: 'signed-out' };
  }
  const { data: profile, error } = await supabase.from('profiles').select('current_house_id').eq('id', uid).maybeSingle();
  // "אין בית" רק כשהפרופיל באמת נקרא. שגיאה או תשובה ריקה הן תקלה זמנית, והווידג'ט ישאיר את העותק האחרון.
  if (error || !profile) return { state: 'error' };
  const houseId = profile.current_house_id as string | null;
  return houseId ? { state: 'ok', houseId } : { state: 'no-house' };
}

export async function loadShopping(limit = 50): Promise<WidgetData<ShoppingSnapshot>> {
  try {
    const ctx = await houseContext();
    if (ctx.state !== 'ok') return ctx;
    const { data, error, count } = await supabase
      .from('shopping_items')
      .select('name, quantity', { count: 'exact' })
      .eq('house_id', ctx.houseId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) return { state: 'error' };
    return { state: 'ok', data: { items: (data ?? []) as ShoppingSnapshot['items'], total: count ?? data?.length ?? 0 } };
  } catch {
    return { state: 'error' };
  }
}

export async function loadPresence(): Promise<WidgetData<MemberSnapshot[]>> {
  try {
    const ctx = await houseContext();
    if (ctx.state !== 'ok') return ctx;
    const { data: members, error } = await supabase
      .from('house_members')
      .select('user_id, presence, presence_eta, presence_updated_at, presence_auto')
      .eq('house_id', ctx.houseId)
      .order('joined_at');
    if (error) return { state: 'error' };
    const ids = (members ?? []).map((m) => m.user_id as string);
    const { data: profs, error: profsError } = ids.length ? await supabase.from('profiles').select('*').in('id', ids) : { data: [], error: null };
    // בלי כל השמות (הבקשה נפלה ברשת, או תשובה ריקה/חלקית) לא מציירים "דייר" ו-"?": זו תקלה זמנית, והווידג'ט ישאיר את העותק האחרון.
    const found = new Set((profs ?? []).map((p) => p.id as string));
    if (profsError || ids.some((id) => !found.has(id))) return { state: 'error' };
    const names = new Map((profs ?? []).map((p) => [p.id as string, ((p.full_name as string | null) ?? '').trim()]));
    const chosen = new Map((profs ?? []).map((p) => [p.id as string, (p.avatar_color as string | null) ?? null]));
    const colors = assignAvatarColors(ids.map((id) => ({ id, color: chosen.get(id) ?? null }))); // אותם צבעים כמו באפליקציה
    const sorted = sortByPresence(members ?? []);
    return {
      state: 'ok',
      data: sorted.map((m) => {
        const id = m.user_id as string;
        const full = names.get(id) ?? '';
        return {
          id,
          name: full.split(/\s+/)[0] || 'דייר',
          initials: initials(full),
          color: colors.get(id) ?? '#4F46E5',
          status: effectivePresence(m),
          statusText: presenceText(m),
        };
      }),
    };
  } catch {
    return { state: 'error' };
  }
}
