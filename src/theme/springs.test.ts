/**
 * שמירה מפני קפיצים שרועדים זמן רב.
 * ב-Reanimated 4 ברירת המחדל של withSpring היא mass 4 ו-stiffness 900. מי שמשנה רק damping
 * (או damping ו-stiffness) מקבל קפיץ כמעט בלי ריסון, שממשיך לרעוד שניות אחרי שהתנועה נגמרה.
 * לכן כל קפיץ עם damping חייב לציין גם mass, או להשתמש ב-duration ו-dampingRatio.
 */
import { describe, expect, it } from '@jest/globals';

// בפרויקט אין טיפוסים של Node, אז מגדירים כאן רק את מה שהבדיקה צריכה.
type Dirent = { name: string; isDirectory(): boolean };
declare const require: (id: string) => unknown;
declare const __dirname: string;
const fs = require('fs') as {
  readdirSync(dir: string, opts: { withFileTypes: true }): Dirent[];
  readFileSync(file: string, enc: 'utf8'): string;
};
const path = require('path') as { join(...p: string[]): string; relative(from: string, to: string): string };

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e: Dirent) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe('withSpring configs', () => {
  const root = path.join(__dirname, '..');
  const configs: { file: string; text: string }[] = [];
  for (const file of sourceFiles(root)) {
    const src = fs.readFileSync(file, 'utf8');
    // withSpring(value, { ... }) עם אובייקט כתוב במקום
    for (const m of src.matchAll(/withSpring\([^{}()]*(?:\([^()]*\)[^{}()]*)*,\s*(\{[^}]*\})/g)) {
      configs.push({ file: path.relative(root, file), text: m[1] });
    }
    // const spring = { damping: ..., ... } שמועבר ל-withSpring
    for (const m of src.matchAll(/const\s+\w*[sS]pring\w*\s*=\s*(\{[^}]*\})/g)) {
      configs.push({ file: path.relative(root, file), text: m[1] });
    }
  }

  it('finds the springs in the app', () => {
    expect(configs.length).toBeGreaterThan(0);
  });

  it.each(configs.map((c) => [c.file, c.text]))('%s %s sets mass or uses duration', (_file: string, text: string) => {
    if (/\bdamping\s*:/.test(text) || /\bstiffness\s*:/.test(text)) {
      expect(text).toMatch(/\bmass\s*:/);
    }
  });
});
