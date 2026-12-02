// עזרים טהורים לאווטארים (בלי תלות ב-React Native), גם לווידג'טים.

// 12 צבעים במרווחי גוון שווים (כ-30 מעלות), מסודרים כך ש-6 הדיירים הראשונים מקבלים גוונים רחוקים מאוד זה מזה:
// אדום, כחול, ירוק, מג'נטה, צהוב, טורקיז; ואחריהם הגוונים שביניהם
export const PALETTE = [
  '#CA2121', '#2121CA', '#21CA21', '#CA21CA', '#BDA00F', '#13AEAE',
  '#CA6721', '#2175CA', '#74BD0F', '#7521CA', '#13AE6E', '#CA2167',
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
