import { Alert } from 'react-native';
import { decode } from 'base64-arraybuffer';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchMembersDirectory } from '@/lib/members';
import { useRealtimeInvalidate } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';
import { useCurrentHouseId, useSession } from '@/lib/session';
import { uuid } from '@/lib/uuid';
import type { HouseMember, Issue, IssueCategory, IssueComment, IssueStatus, IssueUrgency } from '@/types/database';
import { filterIssues, issueImagePath, sortIssues, type IssueFilter } from './helpers';

const key = (houseId: string | null) => ['issues', houseId] as const;
const BUCKET = 'issue-images';
const MAX_WIDTH = 1600;

export function useIssues(filter: IssueFilter = 'all') {
  const houseId = useCurrentHouseId();

  useRealtimeInvalidate('issues', houseId, key(houseId));

  return useQuery({
    queryKey: key(houseId),
    enabled: !!houseId,
    queryFn: async () => {
      const { data, error } = await supabase.from('issues').select('*').eq('house_id', houseId!);
      if (error) throw error;
      return data as Issue[];
    },
    select: (all) => sortIssues(filterIssues(all, filter)),
  });
}

export interface NewIssue {
  id: string;
  title: string;
  description: string | null;
  category: IssueCategory;
  urgency: IssueUrgency;
  assignee_id: string | null;
  /** URI מקומי של תמונה (אופציונלי) */
  imageUri?: string | null;
}

/** מקטין לרוחב מקסימלי, ממיר ל-JPEG (גם HEIC) ומעלה כ-ArrayBuffer מ-base64. */
async function uploadImage(houseId: string, uri: string): Promise<string> {
  const path = issueImagePath(houseId);
  const loaded = await ImageManipulator.manipulate(uri).renderAsync();
  const ref = loaded.width > MAX_WIDTH
    ? await ImageManipulator.manipulate(loaded).resize({ width: MAX_WIDTH }).renderAsync()
    : loaded;
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  if (!saved.base64) throw new Error('המרת התמונה נכשלה');
  const { error } = await supabase.storage.from(BUCKET).upload(path, decode(saved.base64), { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

export function useReportIssue() {
  const houseId = useCurrentHouseId();
  const { session } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ imageUri, ...input }: NewIssue) => {
      const image_path = imageUri ? await uploadImage(houseId!, imageUri) : null;
      const { data, error } = await supabase
        .from('issues')
        .insert({ ...input, image_path, house_id: houseId!, created_by: session!.user.id, status: 'open' })
        .select().single();
      if (error) {
        if (image_path) await supabase.storage.from(BUCKET).remove([image_path]);
        throw error;
      }
      return data as Issue;
    },
    onMutate: async ({ imageUri: _img, ...input }) => {
      await qc.cancelQueries({ queryKey: key(houseId) });
      const prev = qc.getQueryData<Issue[]>(key(houseId));
      const optimistic: Issue = {
        ...input, house_id: houseId!, status: 'open', image_path: null,
        created_by: session!.user.id, created_at: new Date().toISOString(),
      };
      qc.setQueryData<Issue[]>(key(houseId), (old) => [optimistic, ...(old ?? [])]);
      return { prev };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key(houseId), ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key(houseId) }),
  });
}

function usePatchIssue<V extends { id: string }>(patchOf: (v: V) => Partial<Issue>) {
  const houseId = useCurrentHouseId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: V) => {
      const { error } = await supabase.from('issues').update(patchOf(v)).eq('id', v.id);
      if (error) throw error;
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key(houseId) });
      const prev = qc.getQueryData<Issue[]>(key(houseId));
      qc.setQueryData<Issue[]>(key(houseId), (old) => (old ?? []).map((i) => (i.id === v.id ? { ...i, ...patchOf(v) } : i)));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(key(houseId), ctx?.prev);
      Alert.alert('העדכון נכשל', e instanceof Error ? e.message : 'נסו שוב');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key(houseId) }),
  });
}

export const useUpdateIssueStatus = () =>
  usePatchIssue<{ id: string; status: IssueStatus }>((v) => ({ status: v.status }));

export const useUpdateIssue = () =>
  usePatchIssue<{ id: string; title: string; description: string | null; category: IssueCategory; urgency: IssueUrgency }>(
    ({ id: _id, ...fields }) => fields,
  );

export const useAssignIssue = () =>
  usePatchIssue<{ id: string; assignee_id: string | null }>((v) => ({ assignee_id: v.assignee_id }));

/** מעביר תקלה לארכיון (מחיקה רכה). */
export const useArchiveIssue = () =>
  usePatchIssue<{ id: string; archived: boolean }>((v) => ({ archived_at: v.archived ? new Date().toISOString() : null }));

export function useDeleteIssue() {
  const houseId = useCurrentHouseId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (issue: Issue) => {
      // select() מחזיר את השורות שנמחקו בפועל: בלי זה מחיקה שנחסמה בהרשאות נראית כהצלחה והתקלה "חוזרת"
      const { data, error } = await supabase.from('issues').delete().eq('id', issue.id).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('לא ניתן למחוק את התקלה (אין הרשאה, או שהיא כבר נמחקה)');
      if (issue.image_path) await supabase.storage.from(BUCKET).remove([issue.image_path]);
    },
    onMutate: async (issue) => {
      await qc.cancelQueries({ queryKey: key(houseId) });
      const prev = qc.getQueryData<Issue[]>(key(houseId));
      qc.setQueryData<Issue[]>(key(houseId), (old) => (old ?? []).filter((i) => i.id !== issue.id));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(key(houseId), ctx?.prev);
      Alert.alert('המחיקה נכשלה', e instanceof Error ? e.message : 'נסו שוב');
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key(houseId) }),
  });
}

/** כתובת חתומה לתמונת תקלה. */
export function useIssueImageUrl(path: string | null) {
  return useQuery({
    queryKey: ['issue-image', path],
    enabled: !!path,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path!, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}

/** חברי הבית עם שמות (שאילתה משותפת עם שאר המסכים). */
export function useIssueHouseMembers() {
  const houseId = useCurrentHouseId();
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['issue-house-members', houseId],
    enabled: !!houseId,
    queryFn: async () => {
      const { members, profiles } = await fetchMembersDirectory(qc, houseId!);
      return members.map((m) => ({ ...m, profile: profiles.find((p) => p.id === m.user_id) }));
    },
  });
}

export const memberName = (m?: HouseMember | null) => m?.profile?.full_name || 'דייר';

// ───────── הערות על תקלה ─────────

export function useIssueComments(issueId: string | null) {
  const houseId = useCurrentHouseId();
  useRealtimeInvalidate('issue_comments', houseId, ['issue-comments', issueId]);
  return useQuery({
    queryKey: ['issue-comments', issueId],
    enabled: !!issueId && !!houseId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('issue_comments').select('*').eq('issue_id', issueId!).order('created_at');
      if (error) throw error;
      return data as IssueComment[];
    },
  });
}

/** מספר ההערות לכל תקלה בבית (להצגת 💬 ברשימה). */
export function useIssueCommentCounts() {
  const houseId = useCurrentHouseId();
  useRealtimeInvalidate('issue_comments', houseId, ['issue-comment-counts', houseId]);
  return useQuery({
    queryKey: ['issue-comment-counts', houseId],
    enabled: !!houseId,
    queryFn: async () => {
      const { data, error } = await supabase.from('issue_comments').select('issue_id').eq('house_id', houseId!);
      if (error) throw error;
      const counts = new Map<string, number>();
      for (const r of data ?? []) counts.set(r.issue_id as string, (counts.get(r.issue_id as string) ?? 0) + 1);
      return counts;
    },
    // הטבלה אולי עוד לא קיימת (לפני הרצת מיגרציה 0015): לא מציגים שגיאה, פשוט בלי מספרים
    retry: false,
  });
}

export function useAddIssueComment(issueId: string) {
  const houseId = useCurrentHouseId();
  const { session } = useSession();
  const qc = useQueryClient();
  const k = ['issue-comments', issueId] as const;
  return useMutation({
    mutationFn: async (v: { id: string; body: string }) => {
      const { error } = await supabase
        .from('issue_comments')
        .insert({ id: v.id, issue_id: issueId, house_id: houseId!, author_id: session!.user.id, body: v.body });
      if (error) throw error;
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: k });
      const prev = qc.getQueryData<IssueComment[]>(k);
      const optimistic: IssueComment = {
        id: v.id, issue_id: issueId, house_id: houseId!, author_id: session!.user.id, body: v.body, created_at: new Date().toISOString(),
      };
      qc.setQueryData<IssueComment[]>(k, (old) => [...(old ?? []), optimistic]);
      return { prev };
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(k, ctx?.prev);
      Alert.alert('שליחת ההערה נכשלה', e instanceof Error ? e.message : 'נסו שוב');
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: k });
      qc.invalidateQueries({ queryKey: ['issue-comment-counts', houseId] });
    },
  });
}

export function useDeleteIssueComment(issueId: string) {
  const houseId = useCurrentHouseId();
  const qc = useQueryClient();
  const k = ['issue-comments', issueId] as const;
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('issue_comments').delete().eq('id', id).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('לא ניתן למחוק את ההערה (אין הרשאה, או שהיא כבר נמחקה)');
    },
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: k });
      const prev = qc.getQueryData<IssueComment[]>(k);
      qc.setQueryData<IssueComment[]>(k, (old) => (old ?? []).filter((c) => c.id !== id));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(k, ctx?.prev);
      Alert.alert('המחיקה נכשלה', e instanceof Error ? e.message : 'נסו שוב');
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: k });
      qc.invalidateQueries({ queryKey: ['issue-comment-counts', houseId] });
    },
  });
}

export const newCommentId = uuid;
