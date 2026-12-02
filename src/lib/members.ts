import type { QueryClient } from '@tanstack/react-query';
import { registerAvatarColors } from '@/lib/avatarUtils';
import { supabase } from '@/lib/supabase';
import type { HouseMember, Profile } from '@/types/database';

export interface MembersDirectory {
  members: HouseMember[];
  profiles: Profile[];
}

/**
 * חברי הבית והפרופילים שלהם, בשתי בקשות. כמה מסכים צריכים את אותו מידע (שמות, תפקידים, מי בבית),
 * ולכן כולם עוברים כאן: שאילתה אחת משותפת במקום בקשות כפולות. `staleTime` קובע כמה זמן עותק קיים
 * נחשב טרי (0 = תמיד טרי, כמו ב"מי בבית"); בקשות מקבילות לאותו בית מתאחדות לבקשה אחת.
 */
export function fetchMembersDirectory(qc: QueryClient, houseId: string, staleTime = 30_000): Promise<MembersDirectory> {
  return qc.fetchQuery({
    queryKey: ['members-dir', houseId],
    staleTime,
    queryFn: async (): Promise<MembersDirectory> => {
      const { data, error } = await supabase.from('house_members').select('*').eq('house_id', houseId).order('joined_at');
      if (error) throw error;
      const members = (data ?? []) as HouseMember[];
      registerAvatarColors(members.map((m) => m.user_id)); // צבע ייחודי לכל דייר, לפי סדר ההצטרפות
      const ids = members.map((m) => m.user_id);
      const { data: profs, error: e2 } = ids.length ? await supabase.from('profiles').select('*').in('id', ids) : { data: [], error: null };
      if (e2) throw e2;
      return { members, profiles: (profs ?? []) as Profile[] };
    },
  });
}
