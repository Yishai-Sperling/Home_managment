import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import { Text } from '@/components/ui';
import { useTheme } from '@/theme';

/**
 * מפתח הרכב על וו. כשהרכב פנוי המפתח תלוי ומתנדנד קלות. כשמישהו לוקח את הרכב
 * המפתח יורד מהוו, ובמקומו נשארת תגית צהובה עם השם.
 */
export function CarKey({ busy, holder, size = 64 }: { busy: boolean; holder?: string | null; size?: number }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const drop = useSharedValue(busy ? 1 : 0);
  const swing = useSharedValue(0);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; drop.value = busy ? 1 : 0; return; }
    drop.value = reduce ? (busy ? 1 : 0) : withTiming(busy ? 1 : 0, { duration: 750, easing: Easing.bezier(0.5, 0, 0.3, 1) });
  }, [busy, reduce, drop]);

  useEffect(() => {
    if (busy || reduce) { cancelAnimation(swing); swing.value = 0; return; }
    swing.value = withDelay(800, withRepeat(withSequence(
      withTiming(6, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
      withTiming(-2, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
    ), -1, true));
    return () => cancelAnimation(swing);
  }, [busy, reduce, swing]);

  const key = useAnimatedStyle(() => ({
    opacity: 1 - drop.value,
    transform: [
      { translateY: drop.value * size * 0.8 },
      { translateX: drop.value * -size * 0.4 },
      { rotate: `${swing.value - drop.value * 60}deg` },
    ],
  }));
  const tag = useAnimatedStyle(() => ({ opacity: drop.value, transform: [{ rotate: '-4deg' }, { scale: 0.85 + drop.value * 0.15 }] }));

  return (
    <View style={{ width: size, height: size, alignItems: 'center' }} accessible accessibilityLabel={busy ? `המפתח אצל ${holder ?? 'דייר'}` : 'המפתח על הוו'}>
      <View style={{ width: size * 0.6, height: 7, borderRadius: 4, backgroundColor: colors.borderStrong }} />
      <View style={{ width: 3, height: size * 0.12, backgroundColor: colors.textMuted }} />
      <Animated.View style={[{ position: 'absolute', top: size * 0.16, transformOrigin: 'top' } as object, key]}>
        <Ionicons name="key" size={size * 0.62} color={colors.primary} style={{ transform: [{ rotate: '90deg' }] }} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: size * 0.22, minWidth: size * 0.7, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 3, backgroundColor: colors.note, alignItems: 'center' }, tag]}>
        <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '600', color: colors.noteText }}>{holder ?? ''}</Text>
      </Animated.View>
    </View>
  );
}
