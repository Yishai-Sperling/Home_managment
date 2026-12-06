import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import * as Location from 'expo-location';
import { Card, Text } from '@/components/ui';
import { useCurrentHouse } from '@/features/house/hooks';
import { radius, spacing, useTheme } from '@/theme';
import { useHomeLocation } from './hooks';
import { clearGeoLog, readGeoLog, type GeoLogEntry } from './log';
import { geofenceSupported } from './service';
import { readConfig } from './task';

const stamp = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** מצב זיהוי "בבית/בחוץ" במכשיר הזה ויומן האירועים והמדידות האחרונים. */
export function GeofenceLogCard() {
  const { colors } = useTheme();
  const { houseId } = useCurrentHouse();
  const home = useHomeLocation();
  const [log, setLog] = useState<GeoLogEntry[]>([]);
  const [status, setStatus] = useState<string[]>([]);

  const fetchState = useCallback(async () => {
    let lines: string[] = [];
    try {
      const cfg = await readConfig();
      const bg = await Location.getBackgroundPermissionsAsync();
      const fg = await Location.getForegroundPermissionsAsync();
      lines = [
        `מופעל במכשיר הזה: ${cfg?.enabled && cfg.houseId === houseId ? 'כן' : 'לא'}`,
        `מיקום הבית: ${home ? `נקבע, רדיוס ${home.radius} מ׳` : 'לא נקבע'}`,
        `הרשאת מיקום: ${bg.granted ? 'תמיד' : fg.granted ? 'רק בזמן שימוש (צריך "תמיד")' : 'אין'}`,
      ];
    } catch { /* אבחון בלבד */ }
    return { entries: await readGeoLog(), lines };
  }, [houseId, home]);
  const apply = useCallback((r: { entries: GeoLogEntry[]; lines: string[] }) => { setLog(r.entries); setStatus(r.lines); }, []);
  useEffect(() => {
    let alive = true;
    fetchState().then((r) => { if (alive) apply(r); });
    return () => { alive = false; };
  }, [fetchState, apply]);
  const load = () => { fetchState().then(apply); };

  const btn = { flex: 1, paddingVertical: spacing.sm, alignItems: 'center' as const, borderRadius: radius.md, backgroundColor: colors.surfaceAlt };
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text style={{ fontWeight: '600' }}>{'זיהוי בבית / בחוץ'}</Text>
      {!geofenceSupported() ? <Text variant="small" muted>{'זיהוי אוטומטי עובד רק באפליקציה המותקנת (לא ב-Expo Go).'}</Text> : null}
      {status.map((line) => <Text key={line} variant="small" muted>{line}</Text>)}
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        <Pressable onPress={load} accessibilityRole="button" style={btn}><Text variant="small" style={{ fontWeight: '700' }}>{'רענון'}</Text></Pressable>
        <Pressable onPress={() => { Linking.openSettings().catch(() => {}); }} accessibilityRole="button" style={btn}><Text variant="small" style={{ fontWeight: '700' }}>{'הגדרות האפליקציה'}</Text></Pressable>
        <Pressable onPress={async () => { await clearGeoLog(); setLog([]); }} accessibilityRole="button" style={btn}><Text variant="small" style={{ fontWeight: '700' }}>{'ניקוי'}</Text></Pressable>
      </View>
      {log.length === 0 ? <Text variant="small" muted>{'עוד אין רשומות'}</Text> : null}
      {log.slice(0, 20).map((e, i) => (
        <Text key={i} variant="small" muted>{`${stamp(e.t)}  ${e.text}`}</Text>
      ))}
    </Card>
  );
}
