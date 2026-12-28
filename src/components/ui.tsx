import React from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text as RNText, TextInput, View,
  type PressableProps, type SwitchProps, type TextInputProps, type TextProps, type ViewProps, type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { familyFor, radius, spacing, useTheme, font, type Colors } from '@/theme';

/** תקרה לגודל הפונט כשהמשתמש מגדיל את הטקסט במערכת, כדי שהפריסה לא תישבר (עדיין גדול יותר מהרגיל). */
export const MAX_FONT_SCALE = 1.3;

type Variant = keyof typeof font;

/**
 * מחליף את fontWeight במשפחת הגופן של אותו משקל (IBM Plex Sans Hebrew).
 * ב-Android גופן מותאם לא בוחר משקל לבד, ובדפדפן משקל נוסף היה מעבה את האותיות פעמיים.
 * אם הסגנון כבר קובע fontFamily, משאירים אותו.
 */
export function withFont(style: TextProps['style']) {
  const flat = StyleSheet.flatten(style) ?? {};
  if (flat.fontFamily) return flat;
  return { ...flat, fontFamily: familyFor(flat.fontWeight), fontWeight: 'normal' as const };
}

/** בדפדפן טקסט בלי אותיות עבריות (מספרים, אנגלית, שדה ריק) נצמד לשמאל; מיישרים אותו כמו באפליקציה. */
const webAlign = Platform.OS === 'web' ? ({ textAlign: 'right' } as const) : null;

/** צבעי מתג. בדפדפן מגדירים גם מסילה כבויה (אחרת היא שקופה) וכפתור לבן (ברירת המחדל שם ירוקה). */
export const switchColors = (colors: Colors): Pick<SwitchProps, 'trackColor'> => (Platform.OS === 'web'
  ? { trackColor: { true: colors.ink, false: colors.borderStrong }, thumbColor: '#fff', activeThumbColor: colors.inkText } as Pick<SwitchProps, 'trackColor'>
  : { trackColor: { true: colors.ink, false: colors.borderStrong } });

export function Text({ variant = 'body', muted, style, ...p }: TextProps & { variant?: Variant; muted?: boolean }) {
  const { colors } = useTheme();
  return <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...p} style={withFont([font[variant], webAlign, { color: muted ? colors.textMuted : colors.text }, style])} />;
}

export function Screen({ children, style, ...p }: ViewProps) {
  const { colors } = useTheme();
  return <View {...p} style={[{ flex: 1, backgroundColor: colors.bg }, style]}>{children}</View>;
}

export function Card({ style, ...p }: ViewProps) {
  const { colors } = useTheme();
  return <View {...p} style={[{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border }, style]} />;
}

export function Button({ title, onPress, variant = 'primary', loading, disabled, style, ...p }:
  Omit<PressableProps, 'style'> & { title: string; variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; loading?: boolean; style?: ViewStyle }) {
  const { colors } = useTheme();
  const bg = { primary: colors.primary, secondary: colors.surfaceAlt, danger: colors.danger, ghost: 'transparent' }[variant];
  const fg = { primary: colors.primaryText, secondary: colors.text, danger: '#fff', ghost: colors.primary }[variant];
  return (
    <Pressable
      {...p}
      disabled={disabled || loading}
      onPress={(e) => { Haptics.selectionAsync().catch(() => {}); onPress?.(e); }}
      style={({ pressed }) => [{ backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1, borderRadius: radius.md, paddingVertical: 14, paddingHorizontal: spacing.xl, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} style={withFont({ color: fg, fontSize: 16, fontWeight: '600', textAlign: 'center' })}>{title}</RNText>}
    </Pressable>
  );
}

export function Input({ label, style, ...p }: TextInputProps & { label?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      {label ? <Text variant="label" muted>{label}</Text> : null}
      <TextInput
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        placeholderTextColor={colors.textMuted}
        {...p}
        style={withFont([webAlign, { backgroundColor: colors.bg, color: colors.text, borderColor: colors.border, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: 12, fontSize: 16 }, style])}
      />
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!selected }} style={{ backgroundColor: selected ? colors.ink : colors.surfaceAlt, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: 8, minHeight: 36, justifyContent: 'center' }}>
      <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} style={withFont({ color: selected ? colors.inkText : colors.text, fontWeight: '600', fontSize: 14 })}>{label}</RNText>
    </Pressable>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={{ alignItems: 'center', padding: spacing.xxl, gap: spacing.sm }}>
      <Text variant="heading" style={{ textAlign: 'center' }}>{title}</Text>
      {hint ? <Text muted style={{ textAlign: 'center' }}>{hint}</Text> : null}
    </View>
  );
}

/**
 * מסך טופס/פרטים שנפתח מלמטה (דיווח תקלה, מודעה חדשה וכו').
 * ב-Android (וגם באתר כשהוא מותקן במסך הבית) המסך נפרש מתחת לשורת המצב, ולכן מוסיפים ריווח
 * בגובה האזור הבטוח כדי שהכותרת לא תיחתך. ב-iOS המסך הנפתח כבר יושב מתחת לשורת המצב.
 */
export function SheetModal({ visible, onClose, children }: { visible: boolean; onClose: () => void; children?: React.ReactNode }) {
  const { colors } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const padTop = Platform.OS === 'ios' ? 0 : top + spacing.sm;
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg, paddingTop: padTop, paddingBottom: Platform.OS === 'ios' ? 0 : bottom }}>
        {children}
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function useScreenPadding() {
  const { top } = useSafeAreaInsets();
  return { paddingTop: top + spacing.md, paddingHorizontal: spacing.lg };
}
