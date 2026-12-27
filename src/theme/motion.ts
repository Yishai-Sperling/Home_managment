import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Easing, Keyframe, LinearTransition, withDelay, withSequence, withTiming } from 'react-native-reanimated';

// זום עדין בלבד: בלי שקיפות ובלי תזוזה.
export const softEnter = new Keyframe({
  0: { transform: [{ scale: 0.95 }] },
  100: { transform: [{ scale: 1 }] },
}).duration(180);

export const softExit = new Keyframe({
  0: { transform: [{ scale: 1 }] },
  100: { transform: [{ scale: 0.95 }] },
}).duration(150);

export const softLayout = LinearTransition.duration(180);

/** משך ה"קפיצה": עלייה מהירה, ירידה רכה. בסך הכל פחות משליש שנייה. */
export const POP_UP_MS = 110;
export const POP_DOWN_MS = 170;

/**
 * קפיצת הגדלה קצרה (עיגול ה-וי בקניות, מגנט שנצמד): גדל ל-peak וחוזר ל-1, בלי רעידות.
 * לא משתמשים כאן ב-withSpring: ב-Reanimated 4 ברירת המחדל היא mass 4 ו-stiffness 900,
 * ושינוי של damping בלבד יוצר קפיץ שרועד שניות ארוכות אחרי שהתנועה כבר נגמרה.
 */
export function popScale(peak = 1.2, delay = 0) {
  const pop = withSequence(
    withTiming(peak, { duration: POP_UP_MS, easing: Easing.out(Easing.quad) }),
    withTiming(1, { duration: POP_DOWN_MS, easing: Easing.inOut(Easing.quad) }),
  );
  return delay > 0 ? withDelay(delay, pop) : pop;
}

export interface ListMotion {
  entering: typeof softEnter | undefined;
  exiting: typeof softExit | undefined;
  layout: typeof softLayout | undefined;
}

/**
 * אנימציית כניסה רק לפריטים שנוספים אחרי הטעינה הראשונית של הרשימה
 * (בטעינה הראשונית כל הפריטים מופיעים בלי אנימציה).
 * בדפדפן אין אנימציות רשימה: Keyframe של Reanimated משאיר שם את הפריט החדש ב-position: absolute,
 * ואז הפריט הבא מכסה אותו.
 */
export function useListMotion(loaded: boolean): ListMotion {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => setReady(true), 400);
    return () => clearTimeout(t);
  }, [loaded]);
  if (Platform.OS === 'web') return { entering: undefined, exiting: undefined, layout: undefined };
  return { entering: ready ? softEnter : undefined, exiting: softExit, layout: softLayout };
}
