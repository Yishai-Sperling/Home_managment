import { useEffect, useState } from 'react';

/**
 * true רק אחרי השהיה קצרה מהפתיחה (המסך הראשון כבר מוצג).
 * משמש לדחיית עבודת רקע (רישום להתראות, תזכורות, גיאופנסינג) כדי שלא תתחרה בטעינת המסך הראשון.
 */
export function useAfterStartup(delayMs = 2500): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), delayMs);
    return () => clearTimeout(t);
  }, [delayMs]);
  return ready;
}
