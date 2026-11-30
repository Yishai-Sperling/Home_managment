import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Card, Text } from '@/components/ui';
import { spacing, radius, useTheme } from '@/theme';
import { refreshWidgets } from './handler';
import { OPACITY_LEVELS, readOpacity, writeOpacity, type WidgetOpacity } from './prefs';

/** בחירת שקיפות הרקע של הווידג'טים במסך הבית (אנדרואיד בלבד). */
export function WidgetSettingsSection() {
  const { colors } = useTheme();
  const [value, setValue] = useState<number>(100);
  useEffect(() => { readOpacity().then(setValue); }, []);
  if (Platform.OS !== 'android') return null;
  const pick = async (v: WidgetOpacity) => {
    Haptics.selectionAsync().catch(() => {});
    setValue(v);
    await writeOpacity(v);
    refreshWidgets();
  };
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text style={{ fontWeight: '600' }}>שקיפות הרקע</Text>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        {OPACITY_LEVELS.map((v) => {
          const on = v === value;
          return (
            <Pressable
              key={v}
              onPress={() => pick(v)}
              accessibilityRole="button"
              accessibilityLabel={v === 100 ? 'רקע מלא' : `אטימות ${v} אחוז`}
              accessibilityState={{ selected: on }}
              style={{ flex: 1, paddingVertical: spacing.sm, alignItems: 'center', borderRadius: radius.md, backgroundColor: on ? colors.primary : colors.surfaceAlt }}>
              <Text variant="small" style={{ fontWeight: '700', color: on ? '#FFFFFF' : colors.text }}>{v === 100 ? 'מלא' : `${v}%`}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="small" muted>{"כמה אטום יהיה הרקע של הווידג'טים. ככל שהמספר נמוך יותר, התמונה שמאחוריו נראית יותר."}</Text>
    </Card>
  );
}
