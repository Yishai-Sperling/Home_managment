import React from 'react';
import { View } from 'react-native';

// dir נתמך ב-react-native-web אך לא מופיע בטיפוסים. הוא קובע את הכיוון של start/end בכל העץ (כולל חלונות Modal).
const rtl = { dir: 'rtl' } as object;

export function RtlRoot({ children }: { children: React.ReactNode }) {
  return <View {...rtl} style={{ flex: 1 }}>{children}</View>;
}
