import { describe, expect, it } from '@jest/globals';
import { confirmExit } from './exitCheck';
import type { HomeReading } from './measure';

const noWait = async () => {};
const seq = (...rs: (HomeReading | null)[]) => { let i = 0; return async () => rs[Math.min(i++, rs.length - 1)]; };
const away: HomeReading = { distance: 900, accuracy: 20, verdict: 'away' };
const home: HomeReading = { distance: 30, accuracy: 20, verdict: 'home' };
const unclear: HomeReading = { distance: 160, accuracy: 120, verdict: 'unknown' };

describe('אישור יציאה מהבית', () => {
  it('מסמן בחוץ כשהמדידה מאשרת', async () => {
    expect((await confirmExit(seq(away), [0, 1], noWait)).apply).toBe(true);
  });
  it('מבטל כשהמדידה מראה בבית', async () => {
    expect((await confirmExit(seq(home), [0, 1], noWait)).apply).toBe(false);
  });
  it('לא מסמן בחוץ כשאין מדידה (GPS לא ענה בתוך הבית)', async () => {
    expect((await confirmExit(seq(null, null), [0, 1], noWait)).apply).toBe(false);
  });
  it('לא מסמן בחוץ כשהמדידה לא ברורה גם בניסיון השני', async () => {
    expect((await confirmExit(seq(unclear, unclear), [0, 1], noWait)).apply).toBe(false);
  });
  it('מדידה שנייה שמאשרת בחוץ אחרי מדידה לא ברורה: מסמן', async () => {
    expect((await confirmExit(seq(unclear, away), [0, 1], noWait)).apply).toBe(true);
  });
  it('מדידה שנייה שמראה בבית אחרי שאין מדידה: מבטל', async () => {
    expect((await confirmExit(seq(null, home), [0, 1], noWait)).apply).toBe(false);
  });
});
