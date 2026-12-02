import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';

const LAST_KEY = 'push:last';
const REFRESH_MS = 24 * 60 * 60 * 1000;

let lastToken: string | null = null;

/** Expo Go (ב-SDK 53 ומעלה) לא תומך ב-push מרוחק, וגם סימולטור. מדלגים בשקט. */
function supported() {
  return Device.isDevice && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
}

export function configureNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/** מבקש הרשאה, מקבל Expo Push Token ושומר אותו ב-Supabase. לא זורק שגיאות. */
export async function registerForPush(userId: string): Promise<void> {
  try {
    if (!supported()) return;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'התראות הבית',
        importance: AndroidImportance.HIGH,
        vibrationPattern: [0, 200, 100, 200],
      });
      // ערוץ לתקלות דחופות: התראה בולטת יותר (השרת שולח אליו תקלות בדחיפות "דחוף")
      await Notifications.setNotificationChannelAsync('urgent', {
        name: 'תקלות דחופות',
        importance: AndroidImportance.MAX,
        vibrationPattern: [0, 400, 200, 400, 200, 400],
      });
    }

    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== 'granted') return;

    // אם הטוקן נרשם לאחרונה לאותו משתמש, מדלגים על הבקשות לרשת (נרענן פעם ביום)
    try {
      const raw = await AsyncStorage.getItem(LAST_KEY);
      const last = raw ? (JSON.parse(raw) as { uid: string; token: string; at: number }) : null;
      if (last && last.uid === userId && Date.now() - last.at < REFRESH_MS) { lastToken = last.token; return; }
    } catch { /* ממשיכים לרשום */ }

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!token) return;

    lastToken = token;
    const { error: upsertError } = await supabase.from('push_tokens').upsert(
      { token, user_id: userId, platform: Platform.OS, updated_at: new Date().toISOString() },
      { onConflict: 'token' },
    );
    if (!upsertError) await AsyncStorage.setItem(LAST_KEY, JSON.stringify({ uid: userId, token, at: Date.now() }));
  } catch {
    // התראות הן תוספת: כשל כאן לא צריך להפריע לשימוש באפליקציה
  }
}

/** נקרא לפני התנתקות, כדי שהמכשיר לא ימשיך לקבל התראות של המשתמש הקודם. */
export async function unregisterPush(): Promise<void> {
  try {
    if (lastToken) await supabase.from('push_tokens').delete().eq('token', lastToken);
    lastToken = null;
    await AsyncStorage.removeItem(LAST_KEY);
  } catch {
    // לא קריטי
  }
}

