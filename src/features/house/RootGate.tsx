import React from 'react';
import { ActivityIndicator } from 'react-native';
import { Stack } from 'expo-router';
import { Screen } from '@/components/ui';
import { useProfile, useSession } from '@/lib/session';
import { useTheme } from '@/theme';
import { usePushRegistration } from '@/features/notifications/usePushRegistration';
import { useReminders } from '@/features/notifications/useReminders';
import { useGeofenceSync, useRecheckPresence } from '@/features/geofence/hooks';
import { useHouses } from '@/features/house/hooks';
import { useAfterStartup } from '@/lib/useAfterStartup';
import { useWidgetSync } from '@/features/widgets/useWidgetSync';

/**
 * שער הניווט: אין session → (auth); יש session אך אין בית נוכחי → onboarding; אחרת → (tabs).
 * onboarding פתוח לכל משתמש מחובר (גם "הוספת בית נוסף"), ו-index.tsx מפנה לפי מצב הבית.
 * מחליף את ה-Stack ב-_layout הראשי.
 */
export function RootGate() {
  const { session, loading } = useSession();
  const profile = useProfile();
  const { colors } = useTheme();
  const waiting = loading || (!!session && profile.isLoading);
  useHouses(); // נטען במקביל לפרופיל (ולא אחריו), כדי שכותרת הבית תהיה מוכנה כשהמסך הראשון נפתח
  const hasHouseNow = !!session && !!profile.data?.current_house_id;
  const afterStartup = useAfterStartup();
  usePushRegistration(hasHouseNow, afterStartup);
  useReminders(hasHouseNow && afterStartup);
  useGeofenceSync(hasHouseNow && afterStartup);
  useRecheckPresence();
  useWidgetSync(hasHouseNow && afterStartup);

  if (waiting) {
    return (
      <Screen style={{ alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </Screen>
    );
  }

  const signedIn = !!session;
  const hasHouse = signedIn && !!profile.data?.current_house_id;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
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
