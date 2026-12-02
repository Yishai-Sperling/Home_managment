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
    }
  } catch {
    // משימת רקע לעולם לא זורקת
  }
});

if (Platform.OS === 'android') {
  Notifications.registerTaskAsync(REMINDER_TASK).catch(() => {});
}
