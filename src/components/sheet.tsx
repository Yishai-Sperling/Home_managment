import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Modal, Platform, Pressable, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing, Extrapolation, FadeIn, FadeOut, ReduceMotion, SlideInDown, SlideOutDown, interpolate,
  useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/lib/haptics';
import { Text } from '@/components/ui';
import { radius, spacing, useTheme } from '@/theme';
import { useBlockTabSwipe } from '@/components/gestures';

/** כמה צריך למשוך למטה (נקודות) או באיזו מהירות, כדי שהגיליון ייסגר. מספיק אחד מהשניים. */
export const DISMISS_DISTANCE = 110;
export const DISMISS_VELOCITY = 900;
/** עקומת הגיליון של iOS: יציאה מהירה ונחיתה רכה. */
export const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/** באתר: הדפדפן לא ינסה לגלול כשגוררים את ראש הגיליון, וכך הגרירה לא נקטעת. */
export const noTouchScroll = (Platform.OS === 'web' ? { touchAction: 'none' } : {}) as ViewStyle;

const lightTap = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); };

/**
 * כפתור/מחוות "חזרה" של Android סוגרים את הגיליון הפתוח, במקום לצאת מהמסך או לעבור ללשונית "בית".
 * המאזין האחרון שנרשם נקרא ראשון, כך שגיליון שנפתח מעל גיליון נסגר קודם.
 */
export function useBackClose(onClose: () => void, enabled = true) {
  const ref = useRef(onClose);
  useLayoutEffect(() => { ref.current = onClose; });
  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { ref.current(); return true; });
    return () => sub.remove();
  }, [enabled]);
}

/**
 * גרירה למטה לסגירה. מחזיר את המחווה (לשים על אזור הכותרת), סגנון לגיליון וסגנון לרקע המוחשך.
 * dismissed נקרא אחרי שהגיליון יצא מהמסך (לגיליון שהמסך מסיר מהעץ כשהוא נסגר).
 * כשהגרירה קצרה מדי הגיליון חוזר למקום בקפיץ שממשיך את מהירות האצבע.
 */
export function useSheetDrag(onDismiss: () => void, opts?: { y?: SharedValue<number>; animateOut?: boolean }) {
  const { height } = useWindowDimensions();
  const own = useSharedValue(0);
  const y = opts?.y ?? own;
  const animateOut = opts?.animateOut ?? true;
  const cbRef = useRef(onDismiss);
  useLayoutEffect(() => { cbRef.current = onDismiss; });
  const fire = useCallback(() => { cbRef.current(); }, []);

  const gesture = usePanGesture({
    activeOffsetY: [-10000, 8],
    failOffsetX: [-24, 24],
    onUpdate: (e) => {
      'worklet';
      const t = e.translationY;
      // למעלה: התנגדות של גומי, עד 24 נקודות
      y.set(t >= 0 ? t : -Math.min(24, Math.sqrt(-t) * 3));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY) {
        scheduleOnRN(lightTap);
        if (animateOut) {
          y.set(withTiming(height, { duration: 200, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }, (done) => {
            'worklet';
            if (done) scheduleOnRN(fire);
          }));
        } else {
          scheduleOnRN(fire);
        }
      } else {
        y.set(withSpring(0, { duration: 300, dampingRatio: 0.8, velocity: e.velocityY, reduceMotion: ReduceMotion.System }));
      }
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.get(), [0, height * 0.6], [1, 0], Extrapolation.CLAMP),
  }));
  return { gesture, sheetStyle, backdropStyle, y };
}

/** פס האחיזה הקטן בראש הגיליון: רמז שאפשר למשוך אותו למטה. */
export function SheetHandle() {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingTop: spacing.sm, paddingBottom: spacing.xs }}>
      <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong }} />
    </View>
  );
}

/** כפתור X לסגירה. */
export function CloseX({ onPress, size = 24 }: { onPress: () => void; size?: number }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={12} accessibilityRole="button" accessibilityLabel="סגירה"
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.border : colors.surfaceAlt })}>
      <Ionicons name="close" size={size - 2} color={colors.textMuted} />
    </Pressable>
  );
}

/**
 * ראש הגיליון: פס אחיזה, כותרת ו-X. כל האזור הזה נגרר למטה כדי לסגור.
 * gesture הוא המחווה מ-useSheetDrag.
 */
export function SheetHeader({ title, onClose, gesture, children, style }: {
  title?: string; onClose: () => void; gesture: ReturnType<typeof useSheetDrag>['gesture'];
  children?: React.ReactNode; style?: ViewStyle;
}) {
  return (
    <GestureDetector gesture={gesture}>
      <View collapsable={false} style={[noTouchScroll, style]}>
        <SheetHandle />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 40 }}>
          {children ?? <Text variant="heading" style={{ flex: 1 }}>{title}</Text>}
          <CloseX onPress={onClose} />
        </View>
      </View>
    </GestureDetector>
  );
}

/**
 * גיליון שקופץ מלמטה בתוך המסך (לא Modal): רקע מוחשך שלחיצה עליו סוגרת, פס אחיזה, כותרת ו-X,
 * גרירה למטה לסגירה, וכפתור "חזרה" של Android שסוגר אותו.
 */
export function OverlaySheet({ title, onClose, children, maxHeight }: {
  title: string; onClose: () => void; children: React.ReactNode; maxHeight?: number;
}) {
  const { colors } = useTheme();
  const { gesture, sheetStyle, backdropStyle } = useSheetDrag(onClose);
  useBackClose(onClose);
  useBlockTabSwipe();
  return (
    <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'flex-end', zIndex: 50 }}>
      <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}>
        <Animated.View style={[{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }, backdropStyle]}>
          <Pressable onPress={onClose} accessibilityLabel="סגור" style={{ flex: 1 }} />
        </Animated.View>
      </Animated.View>
      <KeyboardAvoidingView behavior="padding">
        <Animated.View entering={SlideInDown.duration(240).easing(EASE_SHEET)} exiting={SlideOutDown.duration(180)}>
          <Animated.View style={[{
            backgroundColor: colors.surface, borderTopLeftRadius: radius.lg * 1.4, borderTopRightRadius: radius.lg * 1.4,
            paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl, maxHeight,
          }, sheetStyle]}>
            <SheetHeader title={title} onClose={onClose} gesture={gesture} />
            {children}
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

/**
 * מסך טופס/פרטים שנפתח מלמטה (דיווח תקלה, מודעה חדשה וכו'), עם פס אחיזה, כותרת ו-X.
 * נסגר ב-X, בגרירה של הראש למטה, בלחיצה על הרווח המוחשך שמעליו ובכפתור "חזרה" של Android.
 * החלון שקוף והגיליון מצויר בעצמנו, כדי שבזמן הגרירה יראו את האפליקציה מאחוריו.
 */
export function SheetModal({ visible, onClose, title, children }: {
  visible: boolean; onClose: () => void; title?: string; children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  useBlockTabSwipe(mounted);
  const y = useSharedValue(height);
  const { gesture, sheetStyle, backdropStyle } = useSheetDrag(onClose, { y, animateOut: false });
  const hide = useCallback(() => setMounted(false), []);
  // בזמן הסגירה ממשיכים להציג את התוכן האחרון, כדי שהגיליון לא יחליק למטה ריק
  const [last, setLast] = useState({ children, title });
  if (visible && (last.children !== children || last.title !== title)) setLast({ children, title });
  const shown = visible ? { children, title } : last;

  useEffect(() => {
    if (visible) {
      y.set(height);
      y.set(withTiming(0, { duration: 320, easing: EASE_SHEET }));
    } else {
      y.set(withTiming(height, { duration: 220, easing: EASE_OUT }, (done) => {
        'worklet';
        if (done) scheduleOnRN(hide);
      }));
    }
    // הגובה נקרא רק ברגע הפתיחה/הסגירה
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.45)' }, backdropStyle]}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="סגירה" />
        </Animated.View>
        <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={{ flex: 1, paddingTop: Math.max(top, spacing.lg) + spacing.sm }}>
          <Animated.View style={[{
            flex: 1, backgroundColor: colors.bg, borderTopLeftRadius: radius.lg * 1.4, borderTopRightRadius: radius.lg * 1.4,
            paddingBottom: bottom, overflow: 'hidden',
          }, sheetStyle]}>
            <SheetHeader title={shown.title} onClose={onClose} gesture={gesture} style={{ paddingHorizontal: spacing.lg }} />
            <View style={{ flex: 1 }}>{shown.children}</View>
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}
