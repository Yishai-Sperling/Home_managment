import type { QueryCache } from '@tanstack/react-query';
import { registerAvatarColors } from '@/lib/avatarUtils';

interface DirectoryLike { members?: { user_id: string }[] }

/**
 * מעדכן את צבעי האווטארים בכל פעם שרשימת הדיירים ('members-dir') נכנסת למטמון: גם כשהיא נטענת מהרשת
 * וגם כשהיא משוחזרת מהעותק השמור בטלפון (אז ה-queryFn לא רץ). בלי זה, אחרי פתיחה "חמה" הצבעים חוזרים לגיבוי לפי מזהה
 * ושני דיירים יכולים לקבל אותו צבע.
 */
export function watchMemberColors(cache: QueryCache): () => void {
  const apply = (query: { queryKey: readonly unknown[]; state: { data: unknown } }) => {
    if (query.queryKey[0] !== 'members-dir') return;
    const members = (query.state.data as DirectoryLike | undefined)?.members;
    if (Array.isArray(members) && members.length) registerAvatarColors(members.map((m) => m.user_id));
  };
  cache.getAll().forEach(apply);
  return cache.subscribe((event) => { apply(event.query); });
}
