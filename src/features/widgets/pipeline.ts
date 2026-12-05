import { logRefresh } from './log';
import { clearCache, loadPresence, loadShopping, readCache, writeCache, type MemberSnapshot, type ShoppingSnapshot, type WidgetData } from './data';

export const WIDGET_NAMES = { shopping: 'ShoppingWidget', presence: 'WhoIsHomeWidget' } as const;

export type WidgetResult = WidgetData<ShoppingSnapshot> | WidgetData<MemberSnapshot[]>;
export interface Resolved { result: WidgetResult; at?: number }

const RETRY_DELAY_MS = 1500;
const inflight = new Map<string, Promise<Resolved>>();

const fetchFresh = (name: string): Promise<WidgetResult> =>
  name === WIDGET_NAMES.shopping ? loadShopping() : loadPresence();

/**
 * מקור האמת היחיד לנתוני ווידג'ט (משמש גם את המשימה ברקע וגם את הרענון מתוך האפליקציה):
 * מביא נתונים טריים, מנסה שוב פעם אחת בכשל זמני (למשל הרשת עוד לא התעוררה ברקע),
 * ואם עדיין נכשל חוזר לעותק האחרון שנשמר במקום להציג שגיאה. התנתקות אמיתית מוחקת את העותק.
 */
async function resolveOnce(name: string, source: string): Promise<Resolved> {
  const cached = await readCache<WidgetResult>(name);
  let fresh = await fetchFresh(name);
  if (fresh.state === 'error') {
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    fresh = await fetchFresh(name);
  }
  if (fresh.state === 'ok') {
    await writeCache(name, fresh);
    await logRefresh({ source, widget: name, ok: true });
    return { result: fresh, at: Date.now() };
  }
  await logRefresh({ source, widget: name, ok: false, note: fresh.state });
  if (fresh.state === 'error' && cached) return { result: cached.result, at: cached.at || undefined };
  if (fresh.state === 'signed-out') await clearCache(name);
  return { result: fresh };
}

/** כמה טריגרים בו-זמנית (חזרה לאפליקציה, התראה, שינוי נתונים) משתפים טעינה אחת. */
export function resolveWidget(name: string, source = 'app'): Promise<Resolved> {
  const running = inflight.get(name);
  if (running) return running;
  const p = resolveOnce(name, source).finally(() => { inflight.delete(name); });
  inflight.set(name, p);
  return p;
}
