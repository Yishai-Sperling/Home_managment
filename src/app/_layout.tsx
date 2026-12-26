import React, { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { RtlRoot } from '@/components/RtlRoot';
import { RootGate } from '@/features/house/RootGate';
import { AlertHost } from '@/lib/alert';
import { StatusBar } from 'expo-status-bar';
import { focusManager } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CACHE_BUSTER, CACHE_MAX_AGE_MS, shouldPersistQuery } from '@/lib/cachePolicy';
import { persister, queryClient } from '@/lib/queryClient';
import { ensureRTL } from '@/lib/rtl';
import { SessionProvider } from '@/lib/session';
import { useTheme } from '@/theme';
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import {
  useFonts, IBMPlexSansHebrew_300Light, IBMPlexSansHebrew_400Regular, IBMPlexSansHebrew_500Medium,
  IBMPlexSansHebrew_600SemiBold, IBMPlexSansHebrew_700Bold,
} from '@expo-google-fonts/ibm-plex-sans-hebrew';

ensureRTL();

export default function RootLayout() {
  const { colors, scheme } = useTheme();
  // ערכת הצבעים של הניווט: בלי זה רקע המסכים במעבר הוא לבן (ברירת המחדל), וזה מהבהב בין לשוניות
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = { ...base, colors: { ...base.colors, background: colors.bg, card: colors.surface, text: colors.text, border: colors.border, primary: colors.primary } };
  // הגופנים ארוזים עם האפליקציה, כך שהטעינה מהירה. אם היא נכשלת, ממשיכים עם גופן המערכת.
  const [fontsLoaded, fontError] = useFonts({
    IBMPlexSansHebrew_300Light, IBMPlexSansHebrew_400Regular, IBMPlexSansHebrew_500Medium,
    IBMPlexSansHebrew_600SemiBold, IBMPlexSansHebrew_700Bold,
  });

  const [fontWaitOver, setFontWaitOver] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFontWaitOver(true), 3000);
    return () => clearTimeout(t);
  }, []);

  // חזרה לאפליקציה מרעננת את הנתונים (וכך גם מנקה את "מציג מידע שמור" כשחזר החיבור)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
    return () => sub.remove();
  }, []);

  if (!fontsLoaded && !fontError && !fontWaitOver) return <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{
            persister,
            maxAge: CACHE_MAX_AGE_MS,
            buster: CACHE_BUSTER,
            dehydrateOptions: { shouldDehydrateQuery: (q) => shouldPersistQuery(q.queryKey, q.state.status) },
          }}>
          <SessionProvider>
            <StatusBar style="auto" />
            <ThemeProvider value={navTheme}>
              <RtlRoot>
                <RootGate />
                <AlertHost />
              </RtlRoot>
            </ThemeProvider>
          </SessionProvider>
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
