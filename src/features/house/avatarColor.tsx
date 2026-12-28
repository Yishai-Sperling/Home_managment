import React from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from '@/lib/haptics';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Text } from '@/components/ui';
import { PALETTE, isAvatarColor } from '@/lib/avatarUtils';
import { supabase } from '@/lib/supabase';
import { useCurrentHouseId, useSession } from '@/lib/session';
import { spacing, useTheme } from '@/theme';
import { byHex } from './toothbrushColors';

const nameOf = (hex: string) => byHex.get(hex.toLowerCase())?.name ?? '';

/** בורר צבע לאווטאר: עיגולים; צבע שדייר אחר בחר מעומעם ונעול; לחיצה על הצבע שנבחר חוזרת לצבע אוטומטי. */
export function AvatarColorPicker({ value, taken, onChange, disabled }: {
  value: string | null | undefined;
  taken: Map<string, string>;
  onChange: (hex: string | null) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const current = isAvatarColor(value) ? value.toLowerCase() : null;
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        {PALETTE.map((hex) => {
          const lower = hex.toLowerCase();
          const selected = lower === current;
          const takenBy = taken.get(lower);
          const isOut = !!takenBy && !selected;
          return (
            <Pressable
              key={hex}
              disabled={disabled || isOut}
              accessibilityLabel={isOut ? `${nameOf(hex)}, תפוס על ידי ${takenBy}` : nameOf(hex)}
              onPress={() => { Haptics.selectionAsync().catch(() => {}); onChange(selected ? null : hex); }}
              style={{
                width: 44, height: 44, borderRadius: 22, backgroundColor: hex, alignItems: 'center', justifyContent: 'center',
                borderWidth: selected ? 3 : 1, borderColor: selected ? colors.primary : colors.border, opacity: isOut ? 0.25 : 1,
              }}>
              {selected ? <MaterialCommunityIcons name="check" size={22} color="#FFFFFF" /> : null}
              {isOut ? <MaterialCommunityIcons name="lock" size={16} color="#FFFFFF" /> : null}
            </Pressable>
          );
        })}
      </View>
      {taken.size > 0 ? (
        <Text variant="small" muted>
          תפוסים: {[...taken.entries()].map(([hex, who]) => `${nameOf(hex)} (${who})`).join(' · ')}
        </Text>
      ) : null}
    </View>
  );
}

/** שמירת צבע האווטאר של המשתמש הנוכחי, עם עדכון אופטימי של רשימת הדיירים (והצבעים באפליקציה). */
export function useSetAvatarColor() {
  const qc = useQueryClient();
  const { session } = useSession();
  const houseId = useCurrentHouseId();
  const uid = session?.user.id;
  return useMutation({
    mutationFn: async (hex: string | null) => {
      if (!uid) throw new Error('not_authenticated');
      const { error } = await supabase.from('profiles').update({ avatar_color: hex }).eq('id', uid);
      if (error) throw error;
    },
    onMutate: async (hex) => {
      await qc.cancelQueries({ queryKey: ['members-dir', houseId] });
      const prevDir = qc.getQueryData(['members-dir', houseId]);
      const prevMembers = qc.getQueryData(['house-members', houseId]);
      qc.setQueryData(['members-dir', houseId], (old: any) =>
        old ? { ...old, profiles: old.profiles?.map((p: any) => (p.id === uid ? { ...p, avatar_color: hex } : p)) } : old);
      qc.setQueryData(['house-members', houseId], (old: any) =>
        old?.map((m: any) => (m.user_id === uid ? { ...m, profile: { ...m.profile, avatar_color: hex } } : m)));
      return { prevDir, prevMembers };
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(['members-dir', houseId], ctx?.prevDir);
      qc.setQueryData(['house-members', houseId], ctx?.prevMembers);
      Alert.alert('שמירת הצבע נכשלה', e instanceof Error ? e.message : 'נסו שוב');
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['members-dir', houseId] });
      qc.invalidateQueries({ queryKey: ['house-members', houseId] });
    },
  });
}
