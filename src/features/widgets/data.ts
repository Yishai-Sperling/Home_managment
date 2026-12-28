import AsyncStorage from '@react-native-async-storage/async-storage';
import { isAnnouncementActive } from '@/features/announcements/helpers';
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

// שמות וצבעים משתנים לעיתים רחוקות: נשמרים בטלפון, ובכל רענון ברקע נמשכת רק הנוכחות
const NAMES_KEY = 'widget:names';
const NAMES_TTL_MS = 24 * 60 * 60 * 1000;
type People = Record<string, { name: string; color: string | null }>;

async function readNames(): Promise<People | null> {
  try {
    const raw = await AsyncStorage.getItem(NAMES_KEY);
    const parsed = raw ? (JSON.parse(raw) as { at: number; people: People }) : null;
    return parsed && Date.now() - parsed.at < NAMES_TTL_MS ? parsed.people : null;
  } catch {
    return null;
  }
}

async function writeNames(people: People) {
  try { await AsyncStorage.setItem(NAMES_KEY, JSON.stringify({ at: Date.now(), people })); } catch { /* לא קריטי */ }
}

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
    const names = name ? [name] : ['ShoppingWidget', 'WhoIsHomeWidget', 'CarWidget', 'AnnouncementWidget'];
    const keys = names.map((n) => CACHE_PREFIX + n);
    if (!name) keys.push(NAMES_KEY); // ניקוי מלא (התנתקות)
    await Promise.all(keys.map((k) => AsyncStorage.removeItem(k)));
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

const MEMBER_COLUMNS = 'user_id, presence, presence_eta, presence_updated_at, presence_auto';

interface MemberRow {
  user_id: string;
  presence: PresenceStatus | null;
  presence_eta: string | null;
  presence_updated_at: string | null;
  presence_auto: boolean | null;
  profile?: { full_name: string | null; avatar_color: string | null } | null;
}

/** הדיירים לפי סדר ההצטרפות. עם withNames השמות מגיעים באותה שאילתה (join), כך שאין תשובה חלקית. */
async function fetchMembers(houseId: string, withNames: boolean): Promise<MemberRow[] | null> {
  const columns: string = withNames ? `${MEMBER_COLUMNS}, profile:profiles(full_name, avatar_color)` : MEMBER_COLUMNS;
  const { data, error } = await supabase.from('house_members').select(columns).eq('house_id', houseId).order('joined_at');
  return error ? null : ((data ?? []) as unknown as MemberRow[]);
}

export async function loadPresence({ freshNames = false }: { freshNames?: boolean } = {}): Promise<WidgetData<MemberSnapshot[]>> {
  try {
    const ctx = await houseContext();
    if (ctx.state !== 'ok') return ctx;
    let people = freshNames ? null : await readNames();
    let members = await fetchMembers(ctx.houseId, !people);
    // דייר חדש שעוד לא שמור בטלפון: מביאים הכל מחדש
    if (people && members?.some((m) => !people![m.user_id])) {
      people = null;
      members = await fetchMembers(ctx.houseId, true);
    }
    if (!members) return { state: 'error' };
    if (!people) {
      // דייר בלי פרופיל בתשובה: לא מציירים "דייר" ו-"?", הווידג'ט ישאיר את העותק האחרון
      if (members.some((m) => !m.profile)) return { state: 'error' };
      people = Object.fromEntries(members.map((m) => [m.user_id, { name: (m.profile!.full_name ?? '').trim(), color: m.profile!.avatar_color ?? null }]));
      await writeNames(people);
    }
    const ids = members.map((m) => m.user_id);
    const colors = assignAvatarColors(ids.map((id) => ({ id, color: people![id].color }))); // אותם צבעים כמו באפליקציה
    return {
      state: 'ok',
      data: sortByPresence(members).map((m) => {
        const id = m.user_id;
        const full = people![id].name;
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

// ---------- ווידג'טים חדשים: מפתח הרכב והמודעה האחרונה ----------

export interface CarSnapshot {
  /** מי מחזיק עכשיו את הרכב (שריון שכבר התחיל ועוד לא נגמר), או null אם הרכב פנוי */
  current: { name: string; until: string; purpose: string | null; mine: boolean } | null;
  /** השריון הבא שעוד לא התחיל */
  next: { name: string; startsAt: string; endsAt: string; mine: boolean } | null;
}

export interface AnnouncementSnapshot {
  title: string;
  body: string | null;
  author: string;
  createdAt: string;
  eventDate: string | null;
  high: boolean;
}

interface ReservationRow { user_id: string; starts_at: string; ends_at: string; purpose: string | null }

/** מחלק את השריונים הקרובים ל"עכשיו" ו"הבא" (פונקציה טהורה, נבדקת בטסטים). */
export function summarizeCar(rows: ReservationRow[], nameOf: (id: string) => string, me: string, now = Date.now()): CarSnapshot {
  const live = rows.filter((r) => new Date(r.ends_at).getTime() > now).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const cur = live.find((r) => new Date(r.starts_at).getTime() <= now) ?? null;
  const nxt = live.find((r) => new Date(r.starts_at).getTime() > now) ?? null;
  return {
    current: cur ? { name: nameOf(cur.user_id), until: cur.ends_at, purpose: cur.purpose, mine: cur.user_id === me } : null,
    next: nxt ? { name: nameOf(nxt.user_id), startsAt: nxt.starts_at, endsAt: nxt.ends_at, mine: nxt.user_id === me } : null,
  };
}

/** שמות פרטיים של דיירים: קודם מהעותק השמור בטלפון, ואם חסר מישהו, מהשרת. */
async function firstNames(ids: string[]): Promise<((id: string) => string) | null> {
  const people = (await readNames()) ?? {};
  const missing = ids.filter((id) => !people[id]);
  if (missing.length) {
    const { data, error } = await supabase.from('profiles').select('id, full_name').in('id', missing);
    if (error) return null;
    for (const p of (data ?? []) as { id: string; full_name: string | null }[]) people[p.id] = { name: (p.full_name ?? '').trim(), color: people[p.id]?.color ?? null };
  }
  return (id: string) => people[id]?.name.split(/\s+/)[0] || 'דייר';
}

export async function loadCar(): Promise<WidgetData<CarSnapshot>> {
  try {
    const ctx = await houseContext();
    if (ctx.state !== 'ok') return ctx;
    const { data: s } = await supabase.auth.getSession();
    const me = s.session?.user.id ?? '';
    const { data, error } = await supabase
      .from('car_reservations')
      .select('user_id, starts_at, ends_at, purpose')
      .eq('house_id', ctx.houseId)
      .gt('ends_at', new Date().toISOString())
      .order('starts_at', { ascending: true })
      .limit(3);
    if (error) return { state: 'error' };
    const rows = (data ?? []) as ReservationRow[];
    const nameOf = await firstNames([...new Set(rows.map((r) => r.user_id))]);
    if (!nameOf) return { state: 'error' };
    return { state: 'ok', data: summarizeCar(rows, nameOf, me) };
  } catch {
    return { state: 'error' };
  }
}

/** null = אין בבית מודעה רלוונטית (או בכלל אין מודעות). */
export async function loadAnnouncement(): Promise<WidgetData<AnnouncementSnapshot | null>> {
  try {
    const ctx = await houseContext();
    if (ctx.state !== 'ok') return ctx;
    const { data, error } = await supabase
      .from('announcements')
      .select('title, body, created_by, created_at, event_date, priority')
      .eq('house_id', ctx.houseId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) return { state: 'error' };
    type Row = { title: string; body: string | null; created_by: string; created_at: string; event_date: string | null; priority: string };
    // אותו כלל כמו בלוח: מודעה ישנה (אירוע שעבר, או בלי תאריך ויותר מ-14 ימים) לא מוצגת בווידג'ט
    const row = ((data ?? []) as Row[]).find((r) => isAnnouncementActive(r));
    if (!row) return { state: 'ok', data: null };
    const nameOf = await firstNames([row.created_by]);
    if (!nameOf) return { state: 'error' };
    return {
      state: 'ok',
      data: { title: row.title, body: row.body, author: nameOf(row.created_by), createdAt: row.created_at, eventDate: row.event_date, high: row.priority === 'high' },
    };
  } catch {
    return { state: 'error' };
  }
}
