// עזרים טהורים לאווטארים (בלי תלות ב-React Native), גם לווידג'טים.

// 12 צבעים, מסודרים כך שצבעים דומים רחוקים זה מזה (דיירים ראשונים מקבלים צבעים שונים מאוד)
export const PALETTE = [
  '#4F46E5', '#F97316', '#10B981', '#EC4899', '#0EA5E9', '#F59E0B',
  '#8B5CF6', '#EF4444', '#14B8A6', '#84CC16', '#D946EF', '#06B6D4',
];

/** צבע לפי המזהה בלבד (גיבוי כשעוד אין רשימת דיירים). */
function hashColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/**
 * צבע ייחודי לכל דייר בבית: לפי סדר ההצטרפות. עד 12 דיירים אין שני צבעים זהים,
 * ודייר חדש לא משנה את הצבעים של הקיימים. סדר ההצטרפות זהה בכל מכשיר, ולכן גם הצבעים.
 */
export function assignAvatarColors(idsInJoinOrder: string[]): Map<string, string> {
  const out = new Map<string, string>();
  idsInJoinOrder.forEach((id, i) => out.set(id, PALETTE[i % PALETTE.length]));
  return out;
}

// רישום גלובלי: מסכים ו-Avatar מקבלים את הצבע הייחודי, ווידג'טים (שרצים בלי React) משתמשים באותה פונקציה
const registry = new Map<string, string>();
let version = 0;
const listeners = new Set<() => void>();

/** נקרא כשרשימת הדיירים נטענת (לפי סדר ההצטרפות). מעדכן את הצבעים ומרענן אווטארים שמוצגים. */
export function registerAvatarColors(idsInJoinOrder: string[]) {
  let changed = false;
  assignAvatarColors(idsInJoinOrder).forEach((color, id) => {
    if (registry.get(id) !== color) { registry.set(id, color); changed = true; }
  });
  if (changed) { version++; listeners.forEach((l) => l()); }
}

export const subscribeAvatarColors = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const avatarColorsVersion = () => version;

/** הצבע של דייר: הייחודי אם הרשימה נטענה, אחרת גיבוי לפי מזהה. */
export function avatarColor(seed: string): string {
  return registry.get(seed) ?? hashColor(seed);
}

/** ראשי תיבות: אות ראשונה של המילה הראשונה והאחרונה בשם (עברית ואנגלית). */
export function initials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = Array.from(words[0])[0] ?? '?';
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : '';
  return (first + last).toUpperCase();
}
