import { supabase } from '@/lib/supabase';
import { isMissingAutoParam } from './rpcHelpers';
import type { PresenceStatus } from '@/types/database';

export interface SetPresenceArgs {
  houseId: string;
  status: PresenceStatus | null;
  eta?: string | null;
  /** true כשהעדכון מגיע מהזיהוי האוטומטי (גיאופנסינג) */
  auto?: boolean;
}

/** קורא ל-set_presence; אם המיגרציה החדשה עוד לא רצה בשרת, חוזר לחתימה הישנה (בלי p_auto). */
export async function callSetPresence({ houseId, status, eta = null, auto = false }: SetPresenceArgs) {
  const base = { p_house: houseId, p_status: status, p_eta: eta };
  const first = await supabase.rpc('set_presence', { ...base, p_auto: auto });
  if (!isMissingAutoParam(first.error)) return first;
  return supabase.rpc('set_presence', base);
}
