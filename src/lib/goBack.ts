import { router } from 'expo-router';

/** חזרה למסך הקודם. באתר, אחרי רענון של עמוד פנימי, אין לאן לחזור ולכן עוברים למסך הבית. */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
