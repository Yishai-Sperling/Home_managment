import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { callSetPresence } from './rpc';
import { useCurrentHouseId, useSession } from '@/lib/session';
import { fetchMembersDirectory } from '@/lib/members';
import { useRealtimeInvalidate } from '@/lib/realtime';
import type { PresenceStatus } from '@/types/database';
import type { MemberWithProfile } from '@/features/house/hooks';

type ProfileLite = NonNullable<MemberWithProfile['profile']>;

/** דיירי הבית עם מצב "מי בבית". מתעדכן בזמן אמת. */
export function useMembersPresence() {
  const houseId = useCurrentHouseId();
  const qc = useQueryClient();
  useRealtimeInvalidate('house_members', houseId, ['presence', houseId]);
  return useQuery({
    queryKey: ['presence', houseId],
    enabled: !!houseId,
    queryFn: async (): Promise<MemberWithProfile[]> => {
      const { members, profiles } = await fetchMembersDirectory(qc, houseId!, 0);
      const byId = new Map((profiles as ProfileLite[]).map((p) => [p.id, p]));
      return (members as MemberWithProfile[]).map((m) => ({ ...m, profile: byId.get(m.user_id) }));
    },
  });
}

/** עדכון הסטטוס של המשתמש הנוכחי (null = ניקוי). אופטימי עם rollback. */
export function useSetPresence() {
  const qc = useQueryClient();
  const houseId = useCurrentHouseId();
  const { session } = useSession();
  const uid = session?.user.id;
  return useMutation({
    mutationFn: async (v: { status: PresenceStatus | null; eta?: string | null }) => {
      const { error } = await callSetPresence({ houseId: houseId!, status: v.status, eta: v.eta ?? null, auto: false });
      if (error) throw error;
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: ['presence', houseId] });
      const prev = qc.getQueryData<MemberWithProfile[]>(['presence', houseId]);
      qc.setQueryData<MemberWithProfile[]>(['presence', houseId], (old) => old?.map((m) => m.user_id === uid
        ? { ...m, presence: v.status, presence_eta: v.status === 'soon' ? v.eta ?? null : null, presence_updated_at: new Date().toISOString(), presence_auto: false }
        : m));
      return { prev };
    },
    onError: (_e, _v, ctx) => { qc.setQueryData(['presence', houseId], ctx?.prev); },
    onSettled: () => { qc.invalidateQueries({ queryKey: ['presence', houseId] }); },
  });
}
