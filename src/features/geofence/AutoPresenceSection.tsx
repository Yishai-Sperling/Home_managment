import React, { useEffect, useState } from 'react';
import { Linking, Switch, View } from 'react-native';
import { Alert } from '@/lib/alert';
import * as Haptics from '@/lib/haptics';
import { Button, Card, Chip, Text } from '@/components/ui';
import { useCurrentHouse } from '@/features/house/hooks';
import { spacing, useTheme } from '@/theme';
import { RADIUS_OPTIONS, radiusLabel } from './geo';
import { useAutoPresenceEnabled, useHomeLocation, useSetHomeLocation } from './hooks';
import { applyAutoPresence } from './task';
import { disableAutoPresence, enableAutoPresence, geofenceSupported, getCurrentLatLng, measureAgainstHome } from './service';
import { readKeepAlive, setKeepAlive } from './keepAlive';
import { learnHomeNetwork } from './wifi';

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
  const [keepAlive, setKeepAliveState] = useState(false);
  useEffect(() => { readKeepAlive().then(setKeepAliveState); }, []);

  const toggleKeepAlive = async (next: boolean) => {
    setBusy(true);
    try {
      const ok = await setKeepAlive(next);
      setKeepAliveState(next && ok);
      if (next && !ok) Alert.alert('לא הצלחנו להפעיל', 'בדוק שהמיקום בטלפון דלוק ושלאפליקציה יש הרשאת מיקום "אפשר תמיד", ונסה שוב.');
    } finally { setBusy(false); }
  };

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
      if (r.verdict === 'home') await learnHomeNetwork(houseId);
      setCheckText(`אתה במרחק ${dist} מ׳ מהבית${acc}, רדיוס ${home.radius} מ׳: ${r.verdict === 'home' ? 'בבית' : 'בחוץ'}. הסטטוס עודכן.`);
    } finally { setBusy(false); }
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
    if (!next) { await disableAutoPresence(); setEnabled(false); setKeepAliveState(false); await setKeepAlive(false); return; }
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
      <Text variant="small" muted>{'גם חיבור לוויי-פיי של הבית מסמן "בבית", כשהמיקום כבוי. האפליקציה לומדת את הרשת לבד בפעם הבאה שהמיקום מזהה שאתה בבית.'}</Text>

      {enabled ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '600' }}>שמור את הזיהוי ער</Text>
            <Text variant="small" muted>מציג התראה קבועה בשורת ההתראות, כדי שאנדרואיד לא ירדים את הזיהוי. מתאים אם ההגעה הביתה מזוהה באיחור.</Text>
          </View>
          <Switch value={keepAlive} onValueChange={toggleKeepAlive} disabled={busy} />
        </View>
      ) : null}

      {home ? (
        <View style={{ gap: spacing.sm }}>
          <Button title="בדוק עכשיו מרחק מהבית ועדכן" variant="secondary" onPress={checkNow} loading={busy} disabled={!supported} />
          {checkText ? <Text variant="small" muted>{checkText}</Text> : null}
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
