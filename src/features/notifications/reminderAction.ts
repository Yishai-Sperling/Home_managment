/** פעולה שקטה שנשלחת מהשרת (Push "נתונים בלבד"), למשל ביטול תזכורת מתוזמנת שהפריט שלה נמחק. */
export type ReminderAction =
  | { action: 'cancel-reminders'; ids: string[] }
  | { action: 'refresh-widgets' };

const PREFIX = 'reminder:';

function asObject(v: unknown): Record<string, unknown> | null {
  if (typeof v === 'string') {
    try { return asObject(JSON.parse(v)); } catch { return null; }
  }
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/**
 * מחלץ את הפעולה מתוך מטען משימת הרקע. ב-Android הנתונים מגיעים כמחרוזת JSON (dataString),
 * ולפעמים עטופים בשדה body. מחזיר רק מזהים של תזכורות (מתחילים ב-reminder:).
 */
export function parseReminderAction(payload: unknown): ReminderAction | null {
  const root = asObject(payload);
  if (!root) return null;
  const candidates: (Record<string, unknown> | null)[] = [
    root, asObject(root.data), asObject(root.dataString), asObject(asObject(root.data)?.dataString),
  ];
  for (const c of [...candidates]) {
    if (c) candidates.push(asObject(c.body), asObject(c.data));
  }
  for (const c of candidates) {
    if (c && c.action === 'refresh-widgets') return { action: 'refresh-widgets' };
    if (c && c.action === 'cancel-reminders' && Array.isArray(c.ids)) {
      const ids = c.ids.filter((x): x is string => typeof x === 'string' && x.startsWith(PREFIX));
      return ids.length ? { action: 'cancel-reminders', ids } : null;
    }
  }
  return null;
}
