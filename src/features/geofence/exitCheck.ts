import type { HomeReading } from './measure';

export interface ExitDecision { apply: boolean; text: string }

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * אירוע "יציאה" מהגדר מסמן "בחוץ" רק כשמדידה טרייה מאשרת שאנחנו באמת מחוץ לרדיוס.
 * בתוך הבית ה-GPS חלש (במיוחד בלי וויי-פיי), ואנדרואיד שולח לפעמים "יציאה" שגויה.
 * מדידה שאומרת "בבית" מבטלת; מדידה לא ברורה או חסרה נמדדת שוב, ואם עדיין לא ברור, לא מסמנים "בחוץ".
 * אם באמת יצאת, הפתיחה הבאה של האפליקציה או אירוע הגדר הבא יעדכנו.
 */
export async function confirmExit(
  measure: () => Promise<HomeReading | null>,
  delaysMs: number[] = [0, 20_000],
  wait: (ms: number) => Promise<void> = sleep,
): Promise<ExitDecision> {
  let last = 'אין מדידה';
  for (const d of delaysMs) {
    if (d) await wait(d);
    const r = await measure();
    if (!r) { last = 'אין מדידה'; continue; }
    const acc = r.accuracy != null ? ` ±${Math.round(r.accuracy)}` : '';
    const where = `${Math.round(r.distance)} מ׳${acc}`;
    if (r.verdict === 'away') return { apply: true, text: `יציאה אושרה: ${where}` };
    if (r.verdict === 'home') return { apply: false, text: `יציאה בוטלה: המדידה מראה בבית (${where})` };
    last = `מדידה לא ברורה (${where})`;
  }
  return { apply: false, text: `יציאה לא אושרה: ${last}, נשאר כמו שהיה` };
}
