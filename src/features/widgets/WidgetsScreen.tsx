import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Text, useScreenPadding } from '@/components/ui';
import { radius, spacing, useTheme } from '@/theme';
import { ShoppingModeCard, WidgetOpacityCard } from './WidgetSettingsSection';

/** מסך נפרד לווידג'טים: שקיפות ותצוגת הקניות. הנחיות סוללה והיומן נמצאים במסך האבחון. */
export default function WidgetsScreen() {
  const { colors } = useTheme();
  const pad = useScreenPadding();
  return (
    <Screen>
      <ScrollView contentContainerStyle={[pad, { paddingBottom: spacing.xxl * 2, gap: spacing.xl }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Pressable onPress={() => router.back()} accessibilityLabel="חזרה" style={{ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-forward" size={22} color={colors.text} />
          </Pressable>
          <Text variant="title">{"ווידג'טים"}</Text>
        </View>
        <View style={{ gap: spacing.sm }}>
          <Text variant="label" muted>{'מראה'}</Text>
          <WidgetOpacityCard />
          <ShoppingModeCard />
        </View>
      </ScrollView>
    </Screen>
  );
}
