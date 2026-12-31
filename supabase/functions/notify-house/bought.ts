// התראת "נקנה": מי שהוסיף פריט מקבל הודעה כשמישהו אחר סימן אותו כנקנה.
// כמה פריטים שאותו אדם קנה ברצף יוצאים בהתראה אחת (ראו claim_bought_notification ב-0021).

/** כמה זמן מחכים אחרי סימון "נקנה" לפני השליחה, כדי לאסוף פריטים נוספים שנקנו ביחד. */
export const BOUGHT_BATCH_MS = 60_000;

/** כמה שמות פריטים מוצגים בהתראה לפני "ועוד N". */
export const BOUGHT_MAX_NAMES = 5;

export interface BoughtCheck {
  house: string;
  addedBy: string;
  boughtBy: string;
  /** פריט שנקנה אחרי הזמן הזה שולח בעצמו, ולכן הבדיקה הזו מוותרת לו */
  since: string;
}

/**
 * מתי לבדוק (אחרי BOUGHT_BATCH_MS) אם לשלוח התראת "נקנה":
 *  - מישהו שלא הוסיף את הפריט סימן אותו "נקנה" (since = זמן הסימון).
 *  - ביטול "נקנה" שעוד לא דווח (since = עכשיו), כדי שפריטים שנקנו לפניו באותה קבוצה לא יישארו בלי התראה.
 * אחרת null (הוספה, עריכה, קנייה של מי שהוסיף, ביטול של פריט שכבר דווח).
 */
export function boughtCheck(
  record: Record<string, unknown> | null | undefined,
  old: Record<string, unknown> | null | undefined,
  now: Date = new Date(),
): BoughtCheck | null {
  if (!record || !old || record.status === old.status) return null;
  const src = record.status === "bought" ? record : old;
  if (src.status !== "bought") return null;
  const house = String(src.house_id ?? "");
  const addedBy = String(src.added_by ?? "");
  const boughtBy = src.bought_by ? String(src.bought_by) : "";
  if (!house || !addedBy || !boughtBy || boughtBy === addedBy) return null;
  if (src === record) {
    return src.bought_at ? { house, addedBy, boughtBy, since: String(src.bought_at) } : null;
  }
  if (old.bought_notified_at) return null;
  return { house, addedBy, boughtBy, since: now.toISOString() };
}

/** "אבא קנה/תה: חלב (2)" או "אבא קנה/תה 7 פריטים: חלב, לחם, ביצים, קפה, סבון ועוד 2". */
export function buildBoughtBody(buyer: string, items: string[]): string {
  const name = buyer.trim() || "דייר";
  const list = items.map((s) => s.trim()).filter(Boolean);
  if (list.length <= 1) return `${name} קנה/תה: ${list[0] ?? "פריט מהרשימה"}`;
  const shown = list.slice(0, BOUGHT_MAX_NAMES).join(", ");
  const rest = list.length - BOUGHT_MAX_NAMES;
  return `${name} קנה/תה ${list.length} פריטים: ${shown}${rest > 0 ? ` ועוד ${rest}` : ""}`;
}
