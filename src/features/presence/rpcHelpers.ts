/** האם השרת עוד לא מכיר את הפרמטר p_auto (מיגרציה 0014 עוד לא הורצה). */
export function isMissingAutoParam(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === 'PGRST202' || /could not find the function/i.test(error.message ?? '');
}
