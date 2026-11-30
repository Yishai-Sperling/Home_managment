/** כמה שורות נכנסות בווידג'ט לפי הגובה שלו (dp), אחרי כותרת וריווח. */
export function rowsForHeight(heightDp: number, rowDp: number, reservedDp = 64): number {
  return Math.max(2, Math.min(12, Math.floor((heightDp - reservedDp) / rowDp)));
}
