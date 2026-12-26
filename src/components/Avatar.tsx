import React, { useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui';
import { avatarColor, avatarColorsVersion, initials, readableTextColor, subscribeAvatarColors } from '@/lib/avatarUtils';

export { avatarColor, initials };

/** עיגול צבעוני עם ראשי תיבות. `id` קובע את הצבע (user id), `name` את הכיתוב. */
/** `magnet`: צל קטן מתחת, כמו מגנט על דלת המקרר. */
const MAGNET_SHADOW = { shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 5, shadowOffset: { width: 0, height: 3 }, elevation: 4 } as const;

export function Avatar({ name, id, size = 36, magnet }: { name: string | null | undefined; id: string; size?: number; magnet?: boolean }) {
  useSyncExternalStore(subscribeAvatarColors, avatarColorsVersion); // מתרענן כשרשימת הדיירים נטענת והצבעים מתעדכנים
  const bg = avatarColor(id);
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, magnet ? MAGNET_SHADOW : null]}>
      <Text style={{ color: readableTextColor(bg), fontWeight: '700', fontSize: Math.round(size * 0.4), textAlign: 'center' }}>{initials(name)}</Text>
    </View>
  );
}
