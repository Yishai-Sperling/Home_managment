// עזרים טהורים לאווטארים (בלי תלות ב-React Native), גם לווידג'טים.

import { TOOTHBRUSH_COLORS, isBrushColor } from '@/features/house/toothbrushColors';

// צבע האווטאר = צבע מברשת השיניים שהדייר בחר. מי שעוד לא בחר מקבל צבע אוטומטי שאף דייר בבית לא בחר.
// סדר הצבעים האוטומטיים (אינדקסים בפלטת המברשות, בלי לבן) כך שהראשונים רחוקים מאוד בגוון:
// אדום, כחול, ירוק, צהוב, סגול, ירוק בהיר, ורוד, טורקיז, כתום, תכלת, חום, אפור, שחור
const AUTO_ORDER = [0, 7, 4, 2, 8, 3, 9, 5, 1, 6, 10, 11, 12];
export const PALETTE = AUTO_ORDER.map((i) => TOOTHBRUSH_COLORS[i].hex.toUpperCase());

/** צבע לפי המזהה בלבד (גיבוי כשעוד אין רשימת דיירים). */
function hashColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export interface AvatarMember {
  id: string;
  /** צבע מברשת השיניים שנבחר (אם נבחר) */
  brush?: string | null;
}

/**
 * צבע לכל דייר בבית. מי שבחר צבע מברשת מקבל אותו. השאר, לפי סדר ההצטרפות, מקבלים צבע אוטומטי
 * שאף אחד לא בחר (ושאף דייר אוטומטי אחר לא קיבל), כך שאין שני אווטארים באותו צבע (עד 13 דיירים).
 * סדר ההצטרפות והבחירות זהים בכל מכשיר, ולכן גם הצבעים.
 */
export function assignAvatarColors(membersInJoinOrder: AvatarMember[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const m of membersInJoinOrder) {
    if (isBrushColor(m.brush)) {
      const hex = m.brush.toUpperCase();
      out.set(m.id, hex);
      used.add(hex);
    }
  }
  let n = 0;
  for (const m of membersInJoinOrder) {
    if (out.has(m.id)) continue;
    const free = PALETTE.find((c) => !used.has(c));
    const color = free ?? PALETTE[n++ % PALETTE.length];
    out.set(m.id, color);
    used.add(color);
  }
  return out;
}

/** כיתוב האווטאר: תמיד לבן, חוץ מאווטאר לבן (מברשת לבנה) שבו כיתוב לבן לא היה נראה. */
export function readableTextColor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.92 ? '#111827' : '#FFFFFF';
}

// רישום גלובלי: מסכים ו-Avatar מקבלים את הצבע הייחודי, ווידג'טים (שרצים בלי React) משתמשים באותה פונקציה
const registry = new Map<string, string>();
let version = 0;
const listeners = new Set<() => void>();

/** נקרא כשרשימת הדיירים נטענת (לפי סדר ההצטרפות, עם צבעי המברשות). מעדכן את הצבעים ומרענן אווטארים שמוצגים. */
export function registerAvatarColors(membersInJoinOrder: AvatarMember[]) {
  let changed = false;
  assignAvatarColors(membersInJoinOrder).forEach((color, id) => {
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
