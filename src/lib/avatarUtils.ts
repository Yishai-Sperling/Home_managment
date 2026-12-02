// עזרים טהורים לאווטארים (בלי תלות ב-React Native), גם לווידג'טים.

import { TOOTHBRUSH_COLORS } from '@/features/house/toothbrushColors';

// צבע האווטאר: הצבע שהדייר בחר בהגדרות. מי שעוד לא בחר מקבל צבע אוטומטי שאף דייר בבית לא בחר.
// הפלטה היא צבעי המברשות בלי לבן, בסדר (אינדקסים בפלטת המברשות) כך שהראשונים רחוקים מאוד בגוון:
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
  /** הצבע שהדייר בחר לאווטאר (אם בחר) */
  color?: string | null;
}

const PALETTE_SET = new Set(PALETTE);
/** האם זה צבע תקף לאווטאר (מהפלטה). */
export const isAvatarColor = (hex: string | null | undefined): hex is string => !!hex && PALETTE_SET.has(hex.toUpperCase());

/** צבעים שדיירים אחרים בבית כבר בחרו: hex (באותיות קטנות) -> שם הדייר. */
export function takenAvatarColors(
  members: { user_id: string; profile?: { full_name: string | null; avatar_color?: string | null } }[],
  myId: string | undefined,
): Map<string, string> {
  const taken = new Map<string, string>();
  for (const m of members) {
    const hex = m.profile?.avatar_color;
    if (m.user_id !== myId && isAvatarColor(hex)) taken.set(hex.toLowerCase(), m.profile?.full_name?.trim().split(/\s+/)[0] || 'דייר');
  }
  return taken;
}

/**
 * צבע לכל דייר בבית. מי שבחר צבע מקבל אותו. השאר, לפי סדר ההצטרפות, מקבלים צבע אוטומטי
 * שאף אחד לא בחר (ושאף דייר אוטומטי אחר לא קיבל), כך שאין שני אווטארים באותו צבע (עד 13 דיירים).
 * סדר ההצטרפות והבחירות זהים בכל מכשיר, ולכן גם הצבעים.
 */
export function assignAvatarColors(membersInJoinOrder: AvatarMember[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const m of membersInJoinOrder) {
    if (isAvatarColor(m.color)) {
      const hex = m.color.toUpperCase();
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

/** נקרא כשרשימת הדיירים נטענת (לפי סדר ההצטרפות, עם הצבעים שנבחרו). מעדכן את הצבעים ומרענן אווטארים שמוצגים. */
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
