import { effectivePresence, presenceText, sortByPresence } from '@/features/presence/helpers';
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
  status: PresenceStatus | null;
  statusText: string;
}

export type WidgetData<T> = { state: 'ok'; data: T } | { state: 'signed-out' } | { state: 'no-house' } | { state: 'error' };

async function houseContext(): Promise<{ state: 'ok'; houseId: string } | { state: 'signed-out' } | { state: 'no-house' }> {
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) return { state: 'signed-out' };
  const { data: profile } = await supabase.from('profiles').select('current_house_id').eq('id', uid).maybeSingle();
  const houseId = profile?.current_house_id as string | null | undefined;
  return houseId ? { state: 'ok', houseId } : { state: 'no-house' };
}

export async function loadShopping(limit = 12): Promise<WidgetData<ShoppingSnapshot>> {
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
    const { data: profs } = ids.length ? await supabase.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
    const names = new Map((profs ?? []).map((p) => [p.id as string, (p.full_name as string | null) ?? '']));
    const sorted = sortByPresence(members ?? []);
    return {
      state: 'ok',
      data: sorted.map((m) => ({
        id: m.user_id as string,
        name: (names.get(m.user_id as string) ?? '').trim().split(/\s+/)[0] || 'דייר',
        status: effectivePresence(m),
        statusText: presenceText(m),
      })),
    };
  } catch {
    return { state: 'error' };
  }
}
