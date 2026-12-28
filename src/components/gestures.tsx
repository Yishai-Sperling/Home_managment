import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Platform, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { GestureDetector, useLongPressGesture, usePanGesture } from 'react-native-gesture-handler';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from '@/lib/haptics';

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

const isWeb = Platform.OS === 'web';

type TouchStart = { x: number; y: number; t: number } | null;
type SwipeEvent = GestureResponderEvent & { nativeEvent: { __swipeHandled?: boolean } };

/** באתר: האם המגע התחיל בתוך משהו שנגלל לרוחב (שורת אפשרויות), שאז ההחלקה שייכת לו. */
function startsInHorizontalScroller(target: unknown, stop: unknown): boolean {
  let el = target as HTMLElement | null;
  while (el && el !== stop) {
    if (el.scrollWidth > el.clientWidth + 2) {
      const o = window.getComputedStyle(el).overflowX;
      if (o === 'auto' || o === 'scroll') return true;
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * החלקה לרוחב באתר, בלי לחסום גלילה: רק מקשיבים לתחילת המגע ולסופו ומחליטים כשהאצבע עוזבת.
 * בדפדפן (בעיקר Safari באייפון) מחווה שתופסת את המגע מפריעה לגלילה ונקטעת, ולכן שם לא משתמשים בה.
 * ההחלקה הפנימית ביותר (פריט בקניות) מטפלת ראשונה ומסמנת את האירוע, כדי שהלשוניות לא יזוזו גם הן.
 * edge: רק מגע שמתחיל בקצה הימני (חזרה אחורה).
 */
function useWebSwipe(handlers: { onRight?: () => void; onLeft?: () => void; isEnabled?: () => boolean; edge?: boolean; distance?: number }) {
  const start = useRef<TouchStart>(null);
  const ref = useRef(handlers);
  useLayoutEffect(() => { ref.current = handlers; });
  return useMemo(() => {
    if (!isWeb) return {};
    return {
      onTouchStart: (e: GestureResponderEvent) => {
        const h = ref.current;
        const touches = e.nativeEvent.touches;
        start.current = null;
        if (!touches || touches.length !== 1 || (h.isEnabled && !h.isEnabled())) return;
        const { pageX: x, pageY: y } = touches[0];
        if (h.edge && x < window.innerWidth - 28) return;
        if (startsInHorizontalScroller(e.nativeEvent.target, e.currentTarget)) return;
        start.current = { x, y, t: Date.now() };
      },
      onTouchEnd: (e: SwipeEvent) => {
        const s0 = start.current;
        start.current = null;
        const h = ref.current;
        const t = e.nativeEvent.changedTouches?.[0];
        if (!s0 || !t || e.nativeEvent.__swipeHandled) return;
        const dx = t.pageX - s0.x;
        const dy = t.pageY - s0.y;
        const min = h.distance ?? (h.edge ? 60 : SWIPE_DISTANCE);
        if (Math.abs(dx) < min || Math.abs(dx) < Math.abs(dy) * 1.8 || Date.now() - s0.t > 900) return;
        const fn = dx > 0 ? h.onRight : h.onLeft;
        if (!fn) return;
        e.nativeEvent.__swipeHandled = true;
        fn();
      },
      onTouchCancel: () => { start.current = null; },
    };
  }, []);
}

/**
 * גיליון פתוח בתוך לשונית חוסם את ההחלקה בין הלשוניות, כדי שהחלקה על הגיליון
 * (או על שורת אפשרויות שנגללת לרוחב) לא תעביר לשונית מתחתיו.
 */
const BlockContext = createContext<{ block: () => () => void } | null>(null);

export function useBlockTabSwipe(active = true) {
  const ctx = useContext(BlockContext);
  useEffect(() => (active && ctx ? ctx.block() : undefined), [active, ctx]);
}

function useBlocker(): [SharedValue<boolean>, { block: () => () => void }, () => boolean] {
  const enabled = useSharedValue(true);
  const count = useRef(0);
  const isFree = useCallback(() => count.current === 0, []);
  const api = useMemo(() => ({
    block: () => {
      count.current += 1;
      enabled.set(false);
      return () => { count.current -= 1; if (count.current <= 0) { count.current = 0; enabled.set(true); } };
    },
  }), [enabled]);
  return [enabled, api, isFree];
}

/**
 * החלקה בין הלשוניות. הכיוון לפי הסדר מימין לשמאל: החלקה ימינה עוברת ללשונית הבאה (משמאל בסרגל),
 * החלקה שמאלה ללשונית הקודמת. המסך מתחלף כשמסיימים להחליק; עד אז הוא רק זז מעט עם האצבע.
 * מחוות פנימיות (החלקה על פריט בקניות, על לוח הרכב, גלילה של שורת אפשרויות) נקלטות קודם וגוברות.
 */
export function SwipeTabs({ index, count, onGo, children }: {
  index: number; count: number; onGo: (index: number) => void; children: React.ReactNode;
}) {
  const [enabled, api, isFree] = useBlocker();
  const x = useSharedValue(0);
  const goRef = useRef(onGo);
  useLayoutEffect(() => { goRef.current = onGo; });
  const go = useCallback((i: number) => { selection(); goRef.current(i); }, []);
  const hasNext = index < count - 1;
  const hasPrev = index > 0;

  const web = useWebSwipe({
    isEnabled: isFree,
    onRight: hasNext ? () => go(index + 1) : undefined,
    onLeft: hasPrev ? () => go(index - 1) : undefined,
  });

  const gesture = usePanGesture({
    enabled: isWeb ? false : enabled,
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

  if (isWeb) {
    return (
      <BlockContext.Provider value={api}>
        <View style={{ flex: 1 }} {...web}>{children}</View>
      </BlockContext.Provider>
    );
  }
  return (
    <BlockContext.Provider value={api}>
      <GestureDetector gesture={gesture}>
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

  const web = useWebSwipe({ edge: true, onLeft: back });

  const gesture = usePanGesture({
    enabled: !isWeb,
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

  if (isWeb) return <View style={{ flex: 1 }} {...web}>{children}</View>;
  return (
    <GestureDetector gesture={gesture}>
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

  const web = useWebSwipe({ onRight: next, onLeft: prev, distance: SWIPE_DISTANCE * 0.75 });

  const gesture = usePanGesture({
    enabled: !isWeb,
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

  if (isWeb) return <View style={{ flex: 1 }} {...web}>{children}</View>;
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View collapsable={false} style={[{ flex: 1 }, style]}>{children}</Animated.View>
    </GestureDetector>
  );
}

/** החלקה לרוחב על שורה באתר (פריט בקניות), באותה שיטה שלא חוסמת גלילה. */
export function useWebRowSwipe(onLeft: () => void, onRight: () => void) {
  return useWebSwipe({ onLeft, onRight, distance: 70 });
}

/**
 * לחיצה ארוכה (תפריט מהיר על תקלה או מודעה).
 * באפליקציה: מחווה של ספריית המחוות, שמשתלבת עם ההחלקה בין הלשוניות ומבטלת את הלחיצה הרגילה כשהיא נקלטת.
 * באתר: הלחיצה הארוכה של Pressable (webLongPress), עם ביטול סימון הטקסט ותפריט הדפדפן, שאחרת קוטעים אותה.
 */
export function LongPressArea({ onLongPress, children }: { onLongPress?: () => void; children: React.ReactNode }) {
  const ref = useRef(onLongPress);
  useLayoutEffect(() => { ref.current = onLongPress; });
  const fire = useCallback(() => { ref.current?.(); }, []);
  const gesture = useLongPressGesture({
    enabled: !isWeb && !!onLongPress,
    minDuration: 400,
    maxDistance: 12,
    onActivate: () => {
      'worklet';
      scheduleOnRN(fire);
    },
  });
  if (isWeb) return <View style={webNoSelect}>{children}</View>;
  return (
    <GestureDetector gesture={gesture}>
      <View collapsable={false}>{children}</View>
    </GestureDetector>
  );
}

/** באתר: בלי סימון טקסט ובלי בועת "העתק" של Safari בלחיצה ארוכה. */
export const webNoSelect = (isWeb ? { userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' } : {}) as object;

/** ה-onLongPress שמעבירים ל-Pressable: רק באתר (באפליקציה LongPressArea מטפל בזה). */
export const webLongPress = <T,>(fn: T | undefined): T | undefined => (isWeb ? fn : undefined);
