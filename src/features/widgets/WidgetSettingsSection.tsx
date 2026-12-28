import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import * as Haptics from '@/lib/haptics';
import { Card, Text } from '@/components/ui';
import { spacing, radius, useTheme } from '@/theme';
import { refreshWidgets } from './handler';
import { clearRefreshLog, readRefreshLog, type RefreshEntry } from './log';
import { OPACITY_LEVELS, readOpacity, readShoppingMode, writeOpacity, writeShoppingMode, type ShoppingMode, type WidgetOpacity } from './prefs';

/** בחירת שקיפות הרקע של הווידג'טים במסך הבית (אנדרואיד בלבד). */
export function WidgetOpacityCard() {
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

/** תצוגת ווידג'ט הקניות: קבועה או נגללת. */
export function ShoppingModeCard() {
  const { colors } = useTheme();
  const [mode, setMode] = useState<ShoppingMode>('static');
  useEffect(() => { readShoppingMode().then(setMode); }, []);
  if (Platform.OS !== 'android') return null;
  const pick = async (m: ShoppingMode) => {
    Haptics.selectionAsync().catch(() => {});
    setMode(m);
    await writeShoppingMode(m);
    refreshWidgets('settings');
  };
  const options: { key: ShoppingMode; label: string }[] = [{ key: 'static', label: 'קבועה' }, { key: 'scroll', label: 'נגללת' }];
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text style={{ fontWeight: '600' }}>{"תצוגת ווידג'ט הקניות"}</Text>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        {options.map(({ key, label }) => {
          const on = key === mode;
          return (
            <Pressable
              key={key}
              onPress={() => pick(key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={{ flex: 1, paddingVertical: spacing.sm, alignItems: 'center', borderRadius: radius.md, backgroundColor: on ? colors.primary : colors.surfaceAlt }}>
              <Text variant="small" style={{ fontWeight: '700', color: on ? '#FFFFFF' : colors.text }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="small" muted>{"קבועה: מוצגים כמה פריטים לפי גודל הווידג'ט. נגללת: אפשר לגלול בכל הרשימה. אם משהו לא נראה טוב, חוזרים ל\"קבועה\"."}</Text>
    </Card>
  );
}

/** הנחיות סוללה, רענון ידני ויומן הרענונים של הווידג'טים. */
export function WidgetReliabilityCard() {
  const { colors } = useTheme();
  const [log, setLog] = useState<RefreshEntry[]>([]);
  useEffect(() => { readRefreshLog().then(setLog); }, []);
  if (Platform.OS !== 'android') return null;
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text style={{ fontWeight: '600' }}>{"אמינות הווידג'טים"}</Text>
      <Text variant="small" muted>
        {"כדי שהווידג'טים יתעדכנו גם כשהאפליקציה סגורה, ב-Samsung ובעוד יצרנים: הגדרות האפליקציה ← סוללה ← \"ללא הגבלה\", והוצאה מרשימת \"אפליקציות רדומות\"."}
      </Text>
      <Pressable
        onPress={() => { Linking.openSettings().catch(() => {}); }}
        accessibilityRole="button"
        style={{ paddingVertical: spacing.sm, alignItems: 'center', borderRadius: radius.md, backgroundColor: colors.surfaceAlt }}>
        <Text variant="small" style={{ fontWeight: '700' }}>{'פתיחת הגדרות האפליקציה'}</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        <Pressable
          onPress={async () => { await refreshWidgets('manual'); setLog(await readRefreshLog()); }}
          accessibilityRole="button"
          style={{ flex: 1, paddingVertical: spacing.sm, alignItems: 'center', borderRadius: radius.md, backgroundColor: colors.surfaceAlt }}>
          <Text variant="small" style={{ fontWeight: '700' }}>{"רענון עכשיו"}</Text>
        </Pressable>
        <Pressable
          onPress={async () => { await clearRefreshLog(); setLog([]); }}
          accessibilityRole="button"
          style={{ flex: 1, paddingVertical: spacing.sm, alignItems: 'center', borderRadius: radius.md, backgroundColor: colors.surfaceAlt }}>
          <Text variant="small" style={{ fontWeight: '700' }}>{'ניקוי יומן'}</Text>
        </Pressable>
      </View>
      <Text variant="small" muted>{"יומן רענונים אחרונים (מקור · תוצאה):"}</Text>
      {log.length === 0 ? <Text variant="small" muted>{'עוד אין רשומות'}</Text> : null}
      {log.slice(0, 20).map((e, i) => (
        <Text key={i} variant="small" muted style={{ textAlign: 'left', writingDirection: 'ltr' }}>
          {`${hhmm(e.t)}  ${e.source}${e.widget ? ` · ${e.widget === 'ShoppingWidget' ? 'shop' : 'home'}` : ''}  ${e.ok ? 'ok' : 'FAIL'}${e.note ? ` (${e.note})` : ''}`}
        </Text>
      ))}
    </Card>
  );
}

const hhmm = (t: number) => {
  const d = new Date(t);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
