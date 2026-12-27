import { useColorScheme } from 'react-native';

/**
 * עיצוב "מפתן + מקרר": לבן, שחור וכתום אחד, עם נגיעות של דלת מקרר
 * (מגנטים למי בבית, פתקים צהובים למודעות, מפתח רכב על וו).
 * ink הוא צבע הבחירה ("נבחר", "נקנה"), ו-primary הכתום הוא צבע הפעולה.
 */
export const palette = {
  light: {
    bg: '#FFFFFF', surface: '#FFFFFF', surfaceAlt: '#F2F2F0', border: '#E7E7E4', borderStrong: '#B9B9B4',
    text: '#0C0C0D', textMuted: '#66666C', primary: '#FF4D1A', primaryText: '#FFFFFF',
    primarySoft: '#FFF0EA', ink: '#0C0C0D', inkText: '#FFFFFF',
    success: '#0C0C0D', warning: '#FF4D1A', danger: '#C62D0C',
    dangerSoft: '#FDECE7', successSoft: '#F2F2F0', warningSoft: '#FFF0EA',
    note: '#FFE169', noteText: '#2B2611',
    atHome: '#16A34A', // הטבעת הירוקה סביב מי שבבית, בווידג'ט
  },
  dark: {
    bg: '#0C0C0D', surface: '#141416', surfaceAlt: '#1F1F22', border: '#26262A', borderStrong: '#4A4A50',
    text: '#F4F4F2', textMuted: '#9D9DA4', primary: '#FF6A3D', primaryText: '#0C0C0D',
    primarySoft: '#33190F', ink: '#F4F4F2', inkText: '#0C0C0D',
    success: '#F4F4F2', warning: '#FF6A3D', danger: '#FF7A5C',
    dangerSoft: '#2E1712', successSoft: '#1F1F22', warningSoft: '#33190F',
    note: '#E6C63D', noteText: '#2B2611',
    atHome: '#4ADE80',
  },
};

export type Colors = typeof palette.light;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 10, lg: 14, pill: 999 } as const;

/** משפחות הגופן לפי משקל. ב-Android גופן מותאם לא בוחר משקל לבד, לכן כל משקל הוא משפחה נפרדת. */
export const fontFamilies = {
  '300': 'IBMPlexSansHebrew_300Light',
  '400': 'IBMPlexSansHebrew_400Regular',
  '500': 'IBMPlexSansHebrew_500Medium',
  '600': 'IBMPlexSansHebrew_600SemiBold',
  '700': 'IBMPlexSansHebrew_700Bold',
} as const;

/** ממיר fontWeight למשפחת הגופן המתאימה (bold = 700, ו-800 ומעלה נשארים 700). */
export function familyFor(weight: string | number | undefined): string {
  if (weight === 'bold') return fontFamilies['700'];
  const n = Number(weight ?? 400);
  if (!Number.isFinite(n) || n === 400) return fontFamilies['400'];
  if (n <= 300) return fontFamilies['300'];
  if (n <= 500) return fontFamilies['500'];
  if (n <= 600) return fontFamilies['600'];
  return fontFamilies['700'];
}

export const font = {
  title: { fontSize: 28, fontWeight: '300' as const },
  heading: { fontSize: 18, fontWeight: '600' as const },
  body: { fontSize: 16, fontWeight: '400' as const },
  small: { fontSize: 13, fontWeight: '400' as const },
  label: { fontSize: 14, fontWeight: '600' as const },
};

export function useTheme() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { colors: palette[scheme] as Colors, scheme, spacing, radius, font };
}
