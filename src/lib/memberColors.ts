import type { QueryCache } from '@tanstack/react-query';
import { registerAvatarColors } from '@/lib/avatarUtils';

interface DirectoryLike {
  members?: { user_id: string }[];
  profiles?: { id: string; toothbrush_color?: string | null }[];
}

/**
 * מעדכן את צבעי האווטארים בכל פעם שרשימת הדיירים ('members-dir') נכנסת למטמון: גם כשהיא נטענת מהרשת
 * וגם כשהיא משוחזרת מהעותק השמור בטלפון (אז ה-queryFn לא רץ). בלי זה, אחרי פתיחה "חמה" הצבעים חוזרים לגיבוי לפי מזהה
 * ושני דיירים יכולים לקבל אותו צבע.
 */
export function watchMemberColors(cache: QueryCache): () => void {
  const apply = (query: { queryKey: readonly unknown[]; state: { data: unknown } }) => {
    if (query.queryKey[0] !== 'members-dir') return;
    const dir = query.state.data as DirectoryLike | undefined;
    const members = dir?.members;
    if (!Array.isArray(members) || !members.length) return;
    const brush = new Map((dir?.profiles ?? []).map((p) => [p.id, p.toothbrush_color ?? null]));
    registerAvatarColors(members.map((m) => ({ id: m.user_id, brush: brush.get(m.user_id) ?? null })));
  };
  cache.getAll().forEach(apply);
  return cache.subscribe((event) => { apply(event.query); });
}
