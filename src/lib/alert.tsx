/**
 * Alert של המערכת. ב-web יש מימוש אחר (alert.web.tsx), כי שם Alert.alert של React Native לא עושה כלום.
 * הסיומת חייבת להישאר tsx: Metro מעדיף alert.ts על פני alert.web.tsx, ואז האתר היה מקבל את הגרסה הזאת.
 */
export { Alert } from 'react-native';

/** ב-web מצייר את חלון ההודעה; במכשיר המערכת מציגה אותו בעצמה. */
export function AlertHost() {
  return null;
}
