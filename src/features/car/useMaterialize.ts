import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

const MIN_GAP_MS = 5 * 60_000;
const lastRun = new Map<string, number>();

/**
 * יוצר את מופעי השריון החוזר ל-4 השבועות הקרובים (RPC materialize_recurring, אידמפוטנטי).
 * רץ לכל היותר פעם ב-5 דקות לבית (גם כשכמה מסכים קוראים לו), ומרענן את שאילתות הרכב רק אם נוצרו שורות חדשות.
 */
export function useMaterializeRecurring(houseId: string | null) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!houseId) return;
    const now = Date.now();
    if (now - (lastRun.get(houseId) ?? 0) < MIN_GAP_MS) return;
    lastRun.set(houseId, now);
    let cancelled = false;
    supabase.rpc('materialize_recurring', { p_house: houseId, p_days: 28 }).then(({ data, error }) => {
      if (error) { lastRun.delete(houseId); return; }
      if (!cancelled && typeof data === 'number' && data > 0) qc.invalidateQueries({ queryKey: ['car', houseId] });
    });
    return () => { cancelled = true; };
  }, [houseId, qc]);
}
