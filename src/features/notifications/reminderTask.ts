import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { parseReminderAction } from './reminderAction';

export const REMINDER_TASK = 'house-reminder-actions';

// מוגדר ב-scope של המודול (מיובא מ-index.js), כדי שירוץ גם כשהאפליקציה סגורה.
// כשדייר מוחק אירוע/שריון, השרת שולח הודעה שקטה והמשימה מבטלת את התזכורת המקומית בטלפון הזה.
TaskManager.defineTask(REMINDER_TASK, async ({ data }) => {
  try {
    const action = parseReminderAction(data);
    if (action?.action === 'cancel-reminders') {
      await Promise.all(action.ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
    } else if (action?.action === 'refresh-widgets') {
      // הודעה שקטה מהשרת (מישהו הגיע/יצא, פריט נוסף): מרעננים את הווידג'טים גם כשהאפליקציה סגורה
      const { logRefresh } = await import('@/features/widgets/log');
      await logRefresh({ source: 'push', ok: true, note: 'received' });
      const { refreshWidgets } = await import('@/features/widgets/handler');
      await refreshWidgets('push');
    }
  } catch {
    // משימת רקע לעולם לא זורקת
  }
});

if (Platform.OS === 'android') {
  Notifications.registerTaskAsync(REMINDER_TASK).catch(() => {});
}
