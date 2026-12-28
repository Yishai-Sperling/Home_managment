import React from 'react';
import { ActivityIndicator, Text } from 'react-native';
import { Stack } from 'expo-router';
import { Button, Screen } from '@/components/ui';
import { useProfile, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/theme';
import { usePushRegistration } from '@/features/notifications/usePushRegistration';
import { useReminders } from '@/features/notifications/useReminders';
import { useGeofenceSync, useRecheckPresence } from '@/features/geofence/hooks';
import { gateState } from '@/features/house/gate';
import { useHouses } from '@/features/house/hooks';
import { useAfterStartup } from '@/lib/useAfterStartup';
import { useWidgetSync } from '@/features/widgets/useWidgetSync';
import { SwipeBack } from '@/components/gestures';
import { goBack } from '@/lib/goBack';

/** מסכים פנימיים שאפשר לחזור מהם בהחלקה מהקצה הימני. */
const SWIPE_BACK = new Set(['settings', 'info', 'widgets', 'diagnostics']);

/**
 * שער הניווט: אין session → (auth); יש session אך אין בית נוכחי → onboarding; אחרת → (tabs).
 * onboarding פתוח לכל משתמש מחובר (גם "הוספת בית נוסף"), ו-index.tsx מפנה לפי מצב הבית.
 * מחליף את ה-Stack ב-_layout הראשי.
 */
export function RootGate() {
  const { session, loading } = useSession();
  const profile = useProfile();
  const { colors } = useTheme();
  const gate = gateState({ sessionLoading: loading, signedIn: !!session, profile });
  useHouses(); // נטען במקביל לפרופיל (ולא אחריו), כדי שכותרת הבית תהיה מוכנה כשהמסך הראשון נפתח
  const hasHouseNow = gate === 'ready';
  const afterStartup = useAfterStartup();
  usePushRegistration(hasHouseNow, afterStartup);
  useReminders(hasHouseNow && afterStartup);
  useGeofenceSync(hasHouseNow && afterStartup);
  useRecheckPresence();
  useWidgetSync(hasHouseNow && afterStartup);

  if (gate === 'loading') {
    return (
      <Screen style={{ alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </Screen>
    );
  }

  // הפרופיל לא נטען (אין רשת, טוקן שפג): לא יודעים אם יש בית, ולכן לא מציעים להצטרף או ליצור
  if (gate === 'error') {
    return (
      <Screen style={{ justifyContent: 'center', gap: 12, padding: 24 }}>
        <Text style={{ color: colors.text, fontSize: 16, textAlign: 'center' }}>לא הצלחנו לטעון את הנתונים. בדקו את החיבור לאינטרנט.</Text>
        <Button title="נסו שוב" loading={profile.isFetching} onPress={() => { profile.refetch(); }} />
        <Button title="התנתקות" variant="ghost" onPress={() => { supabase.auth.signOut(); }} />
      </Screen>
    );
  }

  const signedIn = !!session;
  const hasHouse = gate === 'ready';

  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
      screenLayout={({ children, route }) => (SWIPE_BACK.has(route.name) ? <SwipeBack onBack={goBack}>{children}</SwipeBack> : children)}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={hasHouse}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="info" />
        <Stack.Screen name="widgets" />
        <Stack.Screen name="diagnostics" />
      </Stack.Protected>
    </Stack>
  );
}
