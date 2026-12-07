import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { parseReminderAction, wantsWidgetRefresh } from './reminderAction';

export const REMINDER_TASK = 'house-reminder-actions';

// מוגדר ב-scope של המודול (מיובא מ-index.js), כדי שירוץ גם כשהאפליקציה סגורה.
// כשדייר מוחק אירוע/שריון, השרת שולח הודעה שקטה והמשימה מבטלת את התזכורת המקומית בטלפון הזה.
TaskManager.defineTask(REMINDER_TASK, async ({ data }) => {
  try {
    const action = parseReminderAction(data);
    if (action?.action === 'cancel-reminders') {
      await Promise.all(action.ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
    } else if (wantsWidgetRefresh(data)) {
      // הודעה שקטה מהשרת, או התראה רגילה על "מי בבית"/קניות: מרעננים את הווידג'טים גם כשהאפליקציה סגורה
      const silent = action?.action === 'refresh-widgets' || JSON.stringify(data ?? '').includes('refresh-widgets');
      const source = silent ? 'push' : 'push-visible';
      const { logRefresh } = await import('@/features/widgets/log');
      await logRefresh({ source, ok: true, note: 'received' });
      const { refreshWidgets } = await import('@/features/widgets/handler');
      await refreshWidgets(source);
    }
  } catch {
    // משימת רקע לעולם לא זורקת
  }
});

if (Platform.OS === 'android') {
  Notifications.registerTaskAsync(REMINDER_TASK).catch(() => {});
}
