import AsyncStorage from '@react-native-async-storage/async-storage';

/** שקיפות רקע הווידג'טים: אחוז אטימות (100 = מלא). נקרא גם מהמשימה הרצה ברקע. */
export const OPACITY_LEVELS = [100, 80, 60, 40, 20] as const;
export type WidgetOpacity = (typeof OPACITY_LEVELS)[number];
export const DEFAULT_OPACITY: WidgetOpacity = 100;
const KEY = 'widget:opacity';

export async function readOpacity(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const n = raw == null ? DEFAULT_OPACITY : Number(raw);
    return OPACITY_LEVELS.includes(n as WidgetOpacity) ? n : DEFAULT_OPACITY;
  } catch {
    return DEFAULT_OPACITY;
  }
}

export async function writeOpacity(value: WidgetOpacity) {
  try { await AsyncStorage.setItem(KEY, String(value)); } catch { /* לא קריטי */ }
}

/** תצוגת ווידג'ט הקניות: קבועה (כמה פריטים לפי הגובה) או נגללת (כל הרשימה). */
export type ShoppingMode = 'static' | 'scroll';
const MODE_KEY = 'widget:shopping-mode';

export async function readShoppingMode(): Promise<ShoppingMode> {
  try {
    return (await AsyncStorage.getItem(MODE_KEY)) === 'scroll' ? 'scroll' : 'static';
  } catch {
    return 'static';
  }
}

export async function writeShoppingMode(value: ShoppingMode) {
  try { await AsyncStorage.setItem(MODE_KEY, value); } catch { /* לא קריטי */ }
}
