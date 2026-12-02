import { Alert } from 'react-native';
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';
import { useCurrentHouseId, useSession } from '@/lib/session';
import type { Announcement, AnnouncementType, Priority } from '@/types/database';
import { useIssueHouseMembers } from '@/features/issues/hooks';
import { memberNameMap } from '@/features/issues/helpers';
import { sortAnnouncements } from './helpers';

const key = (houseId: string | null) => ['announcements', houseId] as const;

export function useAnnouncements() {
  const houseId = useCurrentHouseId();

  useRealtimeInvalidate('announcements', houseId, key(houseId));

  return useQuery({
    queryKey: key(houseId),
    enabled: !!houseId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('announcements').select('*').eq('house_id', houseId!).order('created_at', { ascending: false });
      if (error) throw error;
      return sortAnnouncements(data as Announcement[]);
    },
  });
}

export interface NewAnnouncement {
  id: string;
  title: string;
  body: string | null;
  type: AnnouncementType;
  priority: Priority;
  event_date: string | null;
}

export function useAddAnnouncement() {
  const houseId = useCurrentHouseId();
  const { session } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: NewAnnouncement) => {
      const { data, error } = await supabase
        .from('announcements')
        .insert({ ...input, house_id: houseId!, created_by: session!.user.id })
        .select().single();
      if (error) throw error;
      return data as Announcement;
    },
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: key(houseId) });
      const prev = qc.getQueryData<Announcement[]>(key(houseId));
      const optimistic: Announcement = {
        ...input, house_id: houseId!, created_by: session!.user.id, created_at: new Date().toISOString(),
      };
      qc.setQueryData<Announcement[]>(key(houseId), (old) => [optimistic, ...(old ?? [])]);
      return { prev };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key(houseId), ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key(houseId) }),
  });
}

export interface AnnouncementPatch {
  id: string;
  title: string;
  body: string | null;
  type: AnnouncementType;
  priority: Priority;
  event_date: string | null;
}

export function useUpdateAnnouncement() {
  const houseId = useCurrentHouseId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...fields }: AnnouncementPatch) => {
      const { error } = await supabase.from('announcements').update(fields).eq('id', id);
      if (error) throw error;
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key(houseId) });
      const prev = qc.getQueryData<Announcement[]>(key(houseId));
      qc.setQueryData<Announcement[]>(key(houseId), (old) => (old ?? []).map((a) => (a.id === v.id ? { ...a, ...v } : a)));
      return { prev };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key(houseId), ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key(houseId) }),
  });
}

export function useDeleteAnnouncement() {
  const houseId = useCurrentHouseId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('announcements').delete().eq('id', id).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('לא ניתן למחוק את המודעה (אין הרשאה, או שהיא כבר נמחקה)');
    },
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: key(houseId) });
      const prev = qc.getQueryData<Announcement[]>(key(houseId));
      qc.setQueryData<Announcement[]>(key(houseId), (old) => (old ?? []).filter((a) => a.id !== id));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(key(houseId), ctx?.prev);
      Alert.alert('המחיקה נכשלה', e instanceof Error ? e.message : 'נסו שוב');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key(houseId) }),
  });
}

/** האם המשתמש הנוכחי מנהל בבית הנוכחי. */
export function useIsAdmin() {
  const houseId = useCurrentHouseId();
  const { session } = useSession();
  const userId = session?.user.id;
  const q = useQuery({
    queryKey: ['is-admin', houseId, userId],
    enabled: !!houseId && !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('house_members').select('role').eq('house_id', houseId!).eq('user_id', userId!).maybeSingle();
      if (error) throw error;
      return data?.role === 'admin';
    },
  });
  return q.data ?? false;
}

/** מפה user_id -> שם, לאווטארים. משתמש בשאילתת חברי הבית של פיצ'ר התקלות (מטמון משותף). */
export function useMemberNames(): Map<string, string> {
  const { data } = useIssueHouseMembers();
  return useMemo(() => memberNameMap(data ?? []), [data]);
}
