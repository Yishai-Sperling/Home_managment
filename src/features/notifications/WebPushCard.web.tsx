import React, { useState, useSyncExternalStore } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Text } from '@/components/ui';
import { spacing, useTheme } from '@/theme';
import { disableWebPush, enableWebPush, getWebPushState, subscribeWebPushState, type WebPushState } from './registerPush.web';

const DISMISSED_KEY = 'web-push:card-dismissed';

const EXPLAIN: Record<WebPushState, string> = {
  on: 'המכשיר הזה מקבל התראות על עדכונים בבית.',
  off: 'קבלת התראה כשמישהו בבית מוסיף קנייה, משריין את הרכב, מפרסם מודעה או מדווח על תקלה.',
  denied: 'ההתראות חסומות. אפשר לאשר אותן בהגדרות המכשיר או הדפדפן, ואז לפתוח את האתר מחדש.',
  'needs-install': 'באייפון ההתראות עובדות רק כשפותחים מהאייקון במסך הבית: כפתור השיתוף, ואז "הוספה למסך הבית".',
  unsupported: 'הדפדפן הזה לא תומך בהתראות. באייפון נדרשת גרסה 16.4 ומעלה.',
};

const isDismissed = () => { try { return window.localStorage.getItem(DISMISSED_KEY) === '1'; } catch { return false; } };

/** הפעלת התראות במכשיר הזה. במסך הבית מוצג רק כשאפשר להפעיל, ובהגדרות תמיד. */
export function WebPushCard({ place }: { place: 'home' | 'settings' }) {
  const { colors } = useTheme();
  const state = useSyncExternalStore(subscribeWebPushState, getWebPushState, getWebPushState);
  const [dismissed, setDismissed] = useState(isDismissed);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (place === 'home' && (state !== 'off' || dismissed) && !busy) return null;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try { await action(); } catch { setFailed(true); } finally { setBusy(false); }
  };
  const dismiss = () => {
    try { window.localStorage.setItem(DISMISSED_KEY, '1'); } catch { /* לא קריטי */ }
    setDismissed(true);
  };

  return (
    <Card style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Ionicons name={state === 'on' ? 'notifications' : 'notifications-outline'} size={24} color={colors.primary} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="label">{state === 'on' ? 'ההתראות פעילות' : 'התראות במכשיר הזה'}</Text>
          <Text variant="small" muted>{EXPLAIN[state]}</Text>
        </View>
        {place === 'home' ? (
          <Pressable onPress={dismiss} accessibilityRole="button" accessibilityLabel="הסתרת ההצעה להפעיל התראות" hitSlop={10}>
            <Ionicons name="close" size={22} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {state === 'off' ? <Button title="הפעלת התראות" loading={busy} onPress={() => run(enableWebPush)} /> : null}
      {state === 'on' ? <Button title="כיבוי במכשיר הזה" variant="secondary" loading={busy} onPress={() => run(disableWebPush)} /> : null}
      {failed ? <Text variant="small" style={{ color: colors.danger }}>הפעולה נכשלה. בדקו את החיבור לאינטרנט ונסו שוב.</Text> : null}
    </Card>
  );
}
