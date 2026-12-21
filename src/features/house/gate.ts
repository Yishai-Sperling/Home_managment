export type GateState = 'loading' | 'error' | 'signed-out' | 'no-house' | 'ready';

/**
 * לאן השער מפנה. "אין בית" נקבע רק מפרופיל שנטען בפועל.
 * לא מסתמכים על isLoading: בזמן שחזור המטמון השמור הוא false למרות שעדיין אין נתונים.
 */
export function gateState({ sessionLoading, signedIn, profile }: {
  sessionLoading: boolean;
  signedIn: boolean;
  profile: { data?: { current_house_id: string | null } | null; isError: boolean };
}): GateState {
  if (sessionLoading) return 'loading';
  if (!signedIn) return 'signed-out';
  if (!profile.data) return profile.isError ? 'error' : 'loading';
  return profile.data.current_house_id ? 'ready' : 'no-house';
}
