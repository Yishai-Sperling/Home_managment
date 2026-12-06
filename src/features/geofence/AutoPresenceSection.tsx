import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Switch, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Button, Card, Chip, Text } from '@/components/ui';
import { useCurrentHouse } from '@/features/house/hooks';
import { spacing, useTheme } from '@/theme';
import { RADIUS_OPTIONS, radiusLabel } from './geo';
import { clearGeoLog, readGeoLog, type GeoLogEntry } from './log';
import { useAutoPresenceEnabled, useHomeLocation, useSetHomeLocation } from './hooks';
import { applyAutoPresence } from './task';
import { disableAutoPresence, enableAutoPresence, geofenceSupported, getCurrentLatLng, measureAgainstHome } from './service';

/** הגדרות "עדכון אוטומטי של מי בבית": מיקום הבית (מנהל) ומתג הפעלה לכל דייר, בהתאם למכשיר. */
export function AutoPresenceSection() {
  const { colors } = useTheme();
  const { houseId, isAdmin } = useCurrentHouse();
  const home = useHomeLocation();
  const { enabled, setEnabled } = useAutoPresenceEnabled(houseId);
  const setHome = useSetHomeLocation();
  const [radius, setRadius] = useState<number>(home?.radius ?? 150);
  const [busy, setBusy] = useState(false);
  const supported = geofenceSupported();
  const [checkText, setCheckText] = useState<string | null>(null);
  const [log, setLog] = useState<GeoLogEntry[]>([]);
  const loadLog = useCallback(() => { readGeoLog().then(setLog); }, []);
  useEffect(() => { loadLog(); }, [loadLog]);

  const checkNow = async () => {
    if (!home || !houseId) return;
    setBusy(true);
    setCheckText(null);
    try {
      const r = await measureAgainstHome(home, true);
      if (!r) { setCheckText('לא הצלחנו לקבל מיקום. בדוק שהמיקום דלוק ושיש הרשאה, ונסה שוב.'); return; }
      const dist = Math.round(r.distance);
      const acc = r.accuracy != null ? ` (דיוק ±${Math.round(r.accuracy)} מ׳)` : '';
      if (r.verdict === 'unknown') {
        setCheckText(`אתה במרחק ${dist} מ׳ מהבית${acc}, קרוב לגבול האזור (${home.radius} מ׳), והמדידה לא מספיק מדויקת כדי להחליט.`);
        return;
      }
      await applyAutoPresence(houseId, r.verdict, true);
      setCheckText(`אתה במרחק ${dist} מ׳ מהבית${acc}, רדיוס ${home.radius} מ׳: ${r.verdict === 'home' ? 'בבית' : 'בחוץ'}. הסטטוס עודכן.`);
    } finally { setBusy(false); loadLog(); }
  };

  const saveHere = () => {
    Alert.alert('קביעת מיקום הבית', 'ודא שאתה נמצא בבית עכשיו. המיקום הנוכחי שלך יישמר כמיקום הבית.', [
      { text: 'ביטול', style: 'cancel' },
      {
        text: 'קבע כאן',
        onPress: async () => {
          setBusy(true);
          try {
            const pos = await getCurrentLatLng();
            if (pos === 'denied') { Alert.alert('אין הרשאה', 'כדי לקבוע את מיקום הבית צריך לאפשר גישה למיקום.'); return; }
            if (pos.accuracy != null && pos.accuracy > 60) {
              const proceed = await new Promise<boolean>((resolve) => Alert.alert(
                'דיוק המיקום נמוך',
                `המיקום הנוכחי מדויק רק עד ±${Math.round(pos.accuracy!)} מ׳, וזה עלול לגרום לזיהוי שגוי. עדיף לנסות שוב ליד חלון או בחוץ. לשמור בכל זאת?`,
                [{ text: 'נסה שוב', style: 'cancel', onPress: () => resolve(false) }, { text: 'שמור בכל זאת', onPress: () => resolve(true) }],
              ));
              if (!proceed) return;
            }
            await setHome.mutateAsync({ lat: pos.lat, lng: pos.lng, radius });
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          } catch {
            Alert.alert('שגיאה', 'לא הצלחנו לקבוע את המיקום. בדוק שה-GPS פועל ונסה שוב.');
          } finally { setBusy(false); }
        },
      },
    ]);
  };

  const clearHome = () => {
    Alert.alert('ניקוי מיקום הבית', 'העדכון האוטומטי יפסיק לעבוד לכל הדיירים עד שייקבע מיקום חדש.', [
      { text: 'ביטול', style: 'cancel' },
      { text: 'נקה', style: 'destructive', onPress: async () => {
        try { await setHome.mutateAsync(null); await disableAutoPresence(); setEnabled(false); }
        catch { Alert.alert('שגיאה', 'הניקוי נכשל, נסה שוב.'); }
      } },
    ]);
  };

  const toggle = async (next: boolean) => {
    if (!houseId) return;
    if (!next) { await disableAutoPresence(); setEnabled(false); return; }
    if (!home) return;
    setBusy(true);
    try {
      const result = await enableAutoPresence(houseId, home);
      if (result === 'ok') { setEnabled(true); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); return; }
      setEnabled(false);
      Alert.alert(
        result === 'foreground_denied' ? 'אין הרשאת מיקום' : 'נדרשת הרשאת "תמיד"',
        result === 'foreground_denied'
          ? 'כדי לזהות מתי אתה בבית צריך לאפשר גישה למיקום.'
          : 'בהגדרות האפליקציה, תחת "מיקום", בחר "אפשר תמיד", כדי שהזיהוי יעבוד גם כשהאפליקציה סגורה.',
        [{ text: 'ביטול', style: 'cancel' }, { text: 'פתח הגדרות', onPress: () => Linking.openSettings() }],
      );
    } catch {
      setEnabled(false);
      Alert.alert('שגיאה', 'לא הצלחנו להפעיל את הזיהוי האוטומטי.');
    } finally { setBusy(false); }
  };

  return (
    <Card style={{ gap: spacing.md }}>
      {!supported ? (
        <Text variant="small" style={{ color: colors.warning }}>זיהוי אוטומטי עובד רק באפליקציה המותקנת במכשיר (לא ב-Expo Go).</Text>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontWeight: '600' }}>עדכן אוטומטית כשאני נכנס או יוצא מהבית</Text>
          <Text variant="small" muted>
            {home ? `מיקום הבית נקבע (רדיוס ${radiusLabel(home.radius)})` : 'קודם צריך שמנהל הבית יקבע את מיקום הבית'}
          </Text>
        </View>
        <Switch value={enabled} onValueChange={toggle} disabled={!home || !supported || busy} />
      </View>

      <Text variant="small" muted>{'המיקום שלך נשאר על הטלפון. לשרת נשלח רק "בבית" או "בחוץ".'}</Text>

      {home ? (
        <View style={{ gap: spacing.sm }}>
          <Button title="בדוק עכשיו מרחק מהבית ועדכן" variant="secondary" onPress={checkNow} loading={busy} disabled={!supported} />
          {checkText ? <Text variant="small" muted>{checkText}</Text> : null}
        </View>
      ) : null}

      {supported ? (
        <View style={{ gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text variant="small" muted>{'יומן זיהוי (אחרונים):'}</Text>
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <Text variant="small" style={{ color: colors.primary }} onPress={loadLog}>{'רענן'}</Text>
              <Text variant="small" style={{ color: colors.primary }} onPress={async () => { await clearGeoLog(); setLog([]); }}>{'נקה'}</Text>
            </View>
          </View>
          {log.length === 0 ? <Text variant="small" muted>{'עוד אין רשומות'}</Text> : null}
          {log.slice(0, 12).map((e, i) => (
            <Text key={i} variant="small" muted>{`${hhmm(e.t)}  ${e.text}`}</Text>
          ))}
        </View>
      ) : null}

      {isAdmin ? (
        <View style={{ gap: spacing.sm, borderTopWidth: 1, borderColor: colors.border, paddingTop: spacing.md }}>
          <Text variant="label" muted>מיקום הבית (מנהל)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {RADIUS_OPTIONS.map((r) => (
              <Chip key={r} label={radiusLabel(r)} selected={radius === r} onPress={() => setRadius(r)} />
            ))}
          </View>
          <Button title={home ? 'עדכן לפי המיקום הנוכחי שלי' : 'קבע לפי המיקום הנוכחי שלי'} variant="secondary" onPress={saveHere} loading={busy || setHome.isPending} />
          {home ? <Button title="נקה מיקום הבית" variant="ghost" onPress={clearHome} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

const hhmm = (t: number) => {
  const d = new Date(t);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
