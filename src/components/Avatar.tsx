import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui';
import { avatarColor, initials } from '@/lib/avatarUtils';

export { avatarColor, initials };

/** עיגול צבעוני עם ראשי תיבות. `id` קובע את הצבע (user id), `name` את הכיתוב. */
export function Avatar({ name, id, size = 36 }: { name: string | null | undefined; id: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: avatarColor(id), alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: Math.round(size * 0.4), textAlign: 'center' }}>{initials(name)}</Text>
    </View>
  );
}
