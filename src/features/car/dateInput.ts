const pad = (n: number) => String(n).padStart(2, '0');

/** ערך ל-<input type="date"> לפי השעון המקומי. */
export const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** ערך ל-<input type="time"> לפי השעון המקומי. */
export const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** מחזיר את `base` עם התאריך והשעה שנבחרו, או null אם אחד מהם ריק או לא תקין. */
export function fromInputs(base: Date, date: string, time: string): Date | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const tm = /^(\d{2}):(\d{2})/.exec(time);
  if (!dm || !tm) return null;
  const d = new Date(base);
  d.setFullYear(+dm[1], +dm[2] - 1, +dm[3]);
  d.setHours(+tm[1], +tm[2], 0, 0);
  return toDateInput(d) === date ? d : null;
}

/** האם היום שנבחר מוקדם מהמינימום (iOS לא אוכף את min של השדה). */
export const beforeMinimum = (date: string, minimum?: Date) => !!minimum && date < toDateInput(minimum);
