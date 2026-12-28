/**
 * רטט: כבוי בכל האפליקציה (ישי ביקש בלי רטט בלחיצות, 28 בדצמבר).
 * כל הקריאות עוברות דרך הקובץ הזה, כך שאם ירצו להחזיר רטט, משנים רק כאן.
 */
export { ImpactFeedbackStyle, NotificationFeedbackType } from 'expo-haptics';

const off = () => Promise.resolve();

export const selectionAsync = off;
export const impactAsync = (_style?: unknown) => off();
export const notificationAsync = (_type?: unknown) => off();
