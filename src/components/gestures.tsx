import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';

/** כמה צריך להחליק לרוחב (נקודות) או באיזו מהירות כדי שהמעבר יקרה. מספיק אחד מהשניים. */
export const SWIPE_DISTANCE = 80;
export const SWIPE_VELOCITY = 700;
/** כמה התוכן זז עם האצבע לפני שהמעבר קורה: רק רמז שההחלקה נקלטה, לא דף שגולש. */
const NUDGE_MAX = 28;

const selection = () => { Haptics.selectionAsync().catch(() => {}); };
const spring0 = (v: number) => {
  'worklet';
  return withSpring(0, { duration: 300, dampingRatio: 0.9, velocity: v, reduceMotion: ReduceMotion.System });
};
/** הזזה קטנה עם התנגדות: עד max נקודות לכל כיוון. */
const nudge = (t: number, max: number) => {
  'worklet';
  const s = t < 0 ? -1 : 1;
  return s * Math.min(max, Math.sqrt(Math.abs(t)) * 2.4);
};

/**
 * גיליון פתוח בתוך לשונית חוסם את ההחלקה בין הלשוניות, כדי שהחלקה על הגיליון
 * (או על שורת אפשרויות שנגללת לרוחב) לא תעביר לשונית מתחתיו.
 */
const BlockContext = createContext<{ block: () => () => void } | null>(null);

export function useBlockTabSwipe(active = true) {
  const ctx = useContext(BlockContext);
  useEffect(() => (active && ctx ? ctx.block() : undefined), [active, ctx]);
}

function useBlocker(): [SharedValue<boolean>, { block: () => () => void }] {
  const enabled = useSharedValue(true);
  const count = useRef(0);
  const api = useMemo(() => ({
    block: () => {
      count.current += 1;
      enabled.set(false);
      return () => { count.current -= 1; if (count.current <= 0) { count.current = 0; enabled.set(true); } };
    },
  }), [enabled]);
  return [enabled, api];
}

/**
 * החלקה בין הלשוניות. הכיוון לפי הסדר מימין לשמאל: החלקה ימינה עוברת ללשונית הבאה (משמאל בסרגל),
 * החלקה שמאלה ללשונית הקודמת. המסך מתחלף כשמסיימים להחליק; עד אז הוא רק זז מעט עם האצבע.
 * מחוות פנימיות (החלקה על פריט בקניות, על לוח הרכב, גלילה של שורת אפשרויות) נקלטות קודם וגוברות.
 */
export function SwipeTabs({ index, count, onGo, children }: {
  index: number; count: number; onGo: (index: number) => void; children: React.ReactNode;
}) {
  const [enabled, api] = useBlocker();
  const x = useSharedValue(0);
  const goRef = useRef(onGo);
  useLayoutEffect(() => { goRef.current = onGo; });
  const go = useCallback((i: number) => { selection(); goRef.current(i); }, []);
  const hasNext = index < count - 1;
  const hasPrev = index > 0;

  const gesture = usePanGesture({
    enabled,
    activeOffsetX: [-30, 30],
    failOffsetY: [-16, 16],
    onUpdate: (e) => {
      'worklet';
      const t = e.translationX;
      const can = t > 0 ? hasNext : hasPrev;
      x.set(nudge(t, can ? NUDGE_MAX : 8));
    },
    onDeactivate: (e) => {
      'worklet';
      const t = e.translationX;
      const fast = Math.abs(e.velocityX) > SWIPE_VELOCITY && Math.sign(e.velocityX) === Math.sign(t);
      if (Math.abs(t) > SWIPE_DISTANCE || fast) {
        if (t > 0 && hasNext) scheduleOnRN(go, index + 1);
        else if (t < 0 && hasPrev) scheduleOnRN(go, index - 1);
      }
      x.set(spring0(e.velocityX * 0.1));
    },
  });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <BlockContext.Provider value={api}>
      <GestureDetector gesture={gesture} touchAction="pan-y">
        <Animated.View collapsable={false} style={[{ flex: 1 }, style]}>{children}</Animated.View>
      </GestureDetector>
    </BlockContext.Provider>
  );
}

/**
 * החלקה מהקצה הימני שמאלה חוזרת למסך הקודם (כמו ב-iOS בעברית). חשוב בעיקר באתר באייפון,
 * שם אין כפתור חזרה. ב-Android החזרה של המערכת ממשיכה לעבוד כרגיל.
 */
export function SwipeBack({ onBack, children }: { onBack: () => void; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const backRef = useRef(onBack);
  useLayoutEffect(() => { backRef.current = onBack; });
  const back = useCallback(() => { selection(); backRef.current(); }, []);

  const gesture = usePanGesture({
    hitSlop: { right: 0, width: 28 },
    activeOffsetX: [-10, 10000],
    failOffsetY: [-20, 20],
    onUpdate: (e) => {
      'worklet';
      x.set(e.translationX < 0 ? -Math.min(64, -e.translationX * 0.35) : 0);
    },
    onDeactivate: (e) => {
      'worklet';
      if (-e.translationX > Math.min(120, width * 0.3) || e.velocityX < -SWIPE_VELOCITY) scheduleOnRN(back);
      x.set(spring0(0));
    },
  });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <GestureDetector gesture={gesture} touchAction="pan-y">
      <Animated.View collapsable={false} style={[{ flex: 1 }, style]}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * החלקה לרוחב על אזור (לוח השעות של הרכב): ימינה = הבא, שמאלה = הקודם, באותו כיוון כמו הלשוניות.
 * נקלטת לפני ההחלקה בין הלשוניות (סף נמוך יותר), ולכן גוברת עליה בתוך האזור.
 */
export function SwipeArea({ onNext, onPrev, children }: { onNext: () => void; onPrev: () => void; children: React.ReactNode }) {
  const x = useSharedValue(0);
  const ref = useRef({ onNext, onPrev });
  useLayoutEffect(() => { ref.current = { onNext, onPrev }; });
  const next = useCallback(() => { selection(); ref.current.onNext(); }, []);
  const prev = useCallback(() => { selection(); ref.current.onPrev(); }, []);

  const gesture = usePanGesture({
    activeOffsetX: [-18, 18],
    failOffsetY: [-12, 12],
    onUpdate: (e) => { 'worklet'; x.set(nudge(e.translationX, 40)); },
    onDeactivate: (e) => {
      'worklet';
      const t = e.translationX;
      const fast = Math.abs(e.velocityX) > SWIPE_VELOCITY && Math.sign(e.velocityX) === Math.sign(t);
      if (Math.abs(t) > SWIPE_DISTANCE * 0.75 || fast) scheduleOnRN(t > 0 ? next : prev);
      x.set(spring0(e.velocityX * 0.1));
    },
  });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <GestureDetector gesture={gesture} touchAction="pan-y">
      <Animated.View collapsable={false} style={[{ flex: 1 }, style]}>{children}</Animated.View>
    </GestureDetector>
  );
}
